"""Strict validation of the ``POST /qr`` request body.

Everything coming from the browser is untrusted. This module:
  * rejects unknown QR types, unknown fields and wrong value types,
  * strips control characters (keeping newlines only in multi-line fields),
  * enforces length limits and formats (URL scheme, e-mail, phone, colours),
  * fills in defaults for the rendering options,
  * builds the final payload and checks it fits the configured size cap.

All problems are collected and reported together, so the UI can show every
invalid field at once.
"""

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

from common.config import get_settings
from common.errors import ValidationError
from common.payloads import build_payload

QR_TYPES = ("text", "url", "wifi", "email", "phone", "sms", "vcard")
EC_LEVELS = ("L", "M", "Q", "H")
FORMATS = ("png", "svg")
WIFI_SECURITY = ("WPA", "WEP", "nopass")

HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
EMAIL = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
PHONE = re.compile(r"^\+?[0-9]{3,15}$")

DEFAULT_OPTIONS: dict[str, Any] = {
    "size": 512,
    "ec": "M",
    "fg": "#000000",
    "bg": "#FFFFFF",
    "format": "png",
    "border": 4,
}
SIZE_RANGE = (128, 1024)
BORDER_RANGE = (0, 10)
TITLE_MAX = 60


@dataclass(frozen=True)
class Field:
    name: str
    kind: str = "str"  # str | url | email | phone | bool | enum
    required: bool = False
    max_len: int = 200
    multiline: bool = False
    choices: tuple[str, ...] = ()


# Which fields each QR type accepts. Anything else in ``data`` is rejected.
SCHEMAS: dict[str, tuple[Field, ...]] = {
    "text": (Field("text", required=True, max_len=1000, multiline=True),),
    "url": (Field("url", kind="url", required=True, max_len=1000),),
    "wifi": (
        Field("ssid", required=True, max_len=32),
        Field("password", max_len=63),
        Field("security", kind="enum", choices=WIFI_SECURITY),
        Field("hidden", kind="bool"),
    ),
    "email": (
        Field("to", kind="email", required=True, max_len=254),
        Field("subject", max_len=200),
        Field("body", max_len=1000, multiline=True),
    ),
    "phone": (Field("number", kind="phone", required=True, max_len=20),),
    "sms": (
        Field("number", kind="phone", required=True, max_len=20),
        Field("message", max_len=500, multiline=True),
    ),
    "vcard": (
        Field("first_name", max_len=50),
        Field("last_name", max_len=50),
        Field("org", max_len=100),
        Field("job_title", max_len=100),
        Field("phone", kind="phone", max_len=20),
        Field("email", kind="email", max_len=254),
        Field("url", kind="url", max_len=300),
    ),
}


@dataclass
class ValidatedRequest:
    type: str
    title: str
    data: dict[str, Any]
    options: dict[str, Any]
    payload: str


@dataclass
class _Collector:
    details: list[dict[str, Any]] = field(default_factory=list)

    def add(self, path: str, message: str) -> None:
        self.details.append({"field": path, "message": message})


def clean_text(value: str, multiline: bool = False) -> str:
    """Remove control characters; keep \\n and \\t only for multi-line fields."""
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    allowed = {"\n", "\t"} if multiline else set()
    cleaned = "".join(
        ch for ch in value if ch in allowed or unicodedata.category(ch) not in ("Cc", "Cf")
    )
    return cleaned.strip()


def _is_int(value: Any) -> bool:
    # bool is a subclass of int in Python; reject it explicitly.
    return isinstance(value, int) and not isinstance(value, bool)


def _valid_url(value: str) -> bool:
    parts = urlsplit(value)
    return parts.scheme in ("http", "https") and bool(parts.netloc) and " " not in value


def _validate_field(f: Field, raw: Any, path: str, errors: _Collector) -> Any:
    if f.kind == "bool":
        if not isinstance(raw, bool):
            errors.add(path, "must be true or false")
            return None
        return raw

    if not isinstance(raw, str):
        errors.add(path, "must be a string")
        return None

    value = clean_text(raw, multiline=f.multiline)
    if f.kind == "phone":
        value = re.sub(r"[\s\-().]", "", value)

    if not value:
        if f.required:
            errors.add(path, "is required")
        return None
    if len(value) > f.max_len:
        errors.add(path, f"must be at most {f.max_len} characters")
        return None

    if f.kind == "url" and not _valid_url(value):
        errors.add(path, "must be a valid http:// or https:// URL")
    elif f.kind == "email" and not EMAIL.match(value):
        errors.add(path, "must be a valid e-mail address")
    elif f.kind == "phone" and not PHONE.match(value):
        errors.add(path, "must be a phone number of 3-15 digits, optionally starting with +")
    elif f.kind == "enum" and value not in f.choices:
        errors.add(path, f"must be one of {', '.join(f.choices)}")
    return value


def _validate_data(qr_type: str, data: Any, errors: _Collector) -> dict[str, Any]:
    if not isinstance(data, dict):
        errors.add("data", "must be an object")
        return {}

    schema = SCHEMAS[qr_type]
    known = {f.name for f in schema}
    for key in data:
        if key not in known:
            errors.add(f"data.{key}", "is not a recognised field for this QR type")

    cleaned: dict[str, Any] = {}
    for f in schema:
        if f.name not in data or data[f.name] is None:
            if f.required:
                errors.add(f"data.{f.name}", "is required")
            continue
        value = _validate_field(f, data[f.name], f"data.{f.name}", errors)
        if value is not None:
            cleaned[f.name] = value

    # Cross-field rules.
    if qr_type == "wifi":
        cleaned.setdefault("security", "WPA")
        cleaned.setdefault("hidden", False)
        password = cleaned.get("password", "")
        if cleaned["security"] == "nopass":
            cleaned.pop("password", None)
        elif cleaned["security"] == "WPA" and not 8 <= len(password) <= 63:
            errors.add("data.password", "WPA passwords must be 8-63 characters")
        elif cleaned["security"] == "WEP" and not password:
            errors.add("data.password", "is required for WEP networks")
    if qr_type == "vcard" and not (cleaned.get("first_name") or cleaned.get("last_name")):
        errors.add("data.first_name", "a first name or last name is required")
    return cleaned


def _validate_options(options: Any, errors: _Collector) -> dict[str, Any]:
    if options is None:
        options = {}
    if not isinstance(options, dict):
        errors.add("options", "must be an object")
        return dict(DEFAULT_OPTIONS)

    for key in options:
        if key not in DEFAULT_OPTIONS:
            errors.add(f"options.{key}", "is not a recognised option")

    out = dict(DEFAULT_OPTIONS)
    for key in DEFAULT_OPTIONS:
        if key in options and options[key] is not None:
            out[key] = options[key]

    for key, (lo, hi) in (("size", SIZE_RANGE), ("border", BORDER_RANGE)):
        if not _is_int(out[key]) or not lo <= out[key] <= hi:
            errors.add(f"options.{key}", f"must be an integer between {lo} and {hi}")

    ec = out["ec"].upper() if isinstance(out["ec"], str) else out["ec"]
    if ec not in EC_LEVELS:
        errors.add("options.ec", "must be one of L, M, Q, H")
    out["ec"] = ec

    fmt = out["format"].lower() if isinstance(out["format"], str) else out["format"]
    if fmt not in FORMATS:
        errors.add("options.format", "must be png or svg")
    out["format"] = fmt

    for key in ("fg", "bg"):
        if not isinstance(out[key], str) or not HEX_COLOR.match(out[key]):
            errors.add(f"options.{key}", "must be a colour like #1A2B3C")
        else:
            out[key] = out[key].upper()
    return out


def validate_request(body: Any) -> ValidatedRequest:
    """Validate a parsed JSON body. Raises ``ValidationError`` listing every problem."""
    errors = _Collector()
    if not isinstance(body, dict):
        raise ValidationError("Request body must be a JSON object")

    unknown = set(body) - {"type", "title", "data", "options"}
    for key in sorted(unknown):
        errors.add(key, "is not a recognised field")

    qr_type = body.get("type")
    if qr_type not in QR_TYPES:
        errors.add("type", f"must be one of {', '.join(QR_TYPES)}")
        raise ValidationError("Request is invalid", errors.details)

    title_raw = body.get("title") or ""
    title = ""
    if not isinstance(title_raw, str):
        errors.add("title", "must be a string")
    else:
        title = clean_text(title_raw)
        if len(title) > TITLE_MAX:
            errors.add("title", f"must be at most {TITLE_MAX} characters")

    data = _validate_data(qr_type, body.get("data"), errors)
    options = _validate_options(body.get("options"), errors)

    if errors.details:
        raise ValidationError("Request is invalid", errors.details)

    payload = build_payload(qr_type, data)
    limit = get_settings().max_payload_chars
    if len(payload) > limit:
        raise ValidationError(
            "Request is invalid",
            [{"field": "data", "message": f"encoded content exceeds {limit} characters"}],
        )
    return ValidatedRequest(qr_type, title, data, options, payload)
