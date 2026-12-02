"""Turn validated, structured user input into the exact string encoded in the QR code.

Formats follow the de-facto standards that phone camera apps understand:
  * Wi-Fi  -> ``WIFI:T:<sec>;S:<ssid>;P:<pwd>;H:<bool>;;`` (ZXing format)
  * Email  -> ``mailto:`` URI (RFC 6068)
  * Phone  -> ``tel:`` URI (RFC 3966)
  * SMS    -> ``SMSTO:<number>:<message>``
  * vCard  -> vCard 3.0 (RFC 2426) with CRLF line endings

Input is assumed to be already validated by ``validators.py``.
"""

from collections.abc import Callable
from typing import Any
from urllib.parse import quote

PREVIEW_CHARS = 80


def _wifi_escape(value: str) -> str:
    # Backslash first, otherwise we would double-escape the escapes we add.
    for ch in ("\\", ";", ",", ":", '"'):
        value = value.replace(ch, "\\" + ch)
    return value


def _vcard_escape(value: str) -> str:
    value = value.replace("\\", "\\\\")
    value = value.replace(",", "\\,").replace(";", "\\;")
    return value.replace("\r\n", "\\n").replace("\n", "\\n")


def _text(d: dict[str, Any]) -> str:
    return d["text"]


def _url(d: dict[str, Any]) -> str:
    return d["url"]


def _wifi(d: dict[str, Any]) -> str:
    security = d.get("security", "WPA")
    hidden = "true" if d.get("hidden") else "false"
    parts = [f"T:{security}", f"S:{_wifi_escape(d['ssid'])}"]
    if security != "nopass":
        parts.append(f"P:{_wifi_escape(d.get('password', ''))}")
    parts.append(f"H:{hidden}")
    return "WIFI:" + ";".join(parts) + ";;"


def _email(d: dict[str, Any]) -> str:
    query = []
    if d.get("subject"):
        query.append("subject=" + quote(d["subject"], safe=""))
    if d.get("body"):
        query.append("body=" + quote(d["body"], safe=""))
    uri = "mailto:" + d["to"]
    return uri + ("?" + "&".join(query) if query else "")


def _phone(d: dict[str, Any]) -> str:
    return "tel:" + d["number"]


def _sms(d: dict[str, Any]) -> str:
    return f"SMSTO:{d['number']}:{d.get('message', '')}"


def _vcard(d: dict[str, Any]) -> str:
    first = d.get("first_name", "")
    last = d.get("last_name", "")
    full = " ".join(p for p in (first, last) if p)
    lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        f"N:{_vcard_escape(last)};{_vcard_escape(first)};;;",
        f"FN:{_vcard_escape(full)}",
    ]
    optional = [
        ("org", "ORG"),
        ("job_title", "TITLE"),
        ("phone", "TEL;TYPE=CELL"),
        ("email", "EMAIL"),
        ("url", "URL"),
    ]
    for key, prop in optional:
        if d.get(key):
            lines.append(f"{prop}:{_vcard_escape(d[key])}")
    lines.append("END:VCARD")
    return "\r\n".join(lines)


BUILDERS: dict[str, Callable[[dict[str, Any]], str]] = {
    "text": _text,
    "url": _url,
    "wifi": _wifi,
    "email": _email,
    "phone": _phone,
    "sms": _sms,
    "vcard": _vcard,
}


def build_payload(qr_type: str, data: dict[str, Any]) -> str:
    """Return the string to encode for a validated ``qr_type`` / ``data`` pair."""
    try:
        builder = BUILDERS[qr_type]
    except KeyError:
        raise ValueError(f"Unknown QR type: {qr_type}") from None
    return builder(data)


def _truncate(value: str, limit: int = PREVIEW_CHARS) -> str:
    value = " ".join(value.split())  # collapse newlines/tabs for a one-line preview
    return value if len(value) <= limit else value[: limit - 1] + "…"


def build_preview(qr_type: str, data: dict[str, Any]) -> str:
    """Human-readable, *non-sensitive* one-line summary stored in the database.

    Never includes the Wi-Fi password: the preview is shown in lists and may appear
    in logs, so it must be safe to display.
    """
    if qr_type == "wifi":
        return _truncate(f"Wi-Fi: {data['ssid']} ({data.get('security', 'WPA')})")
    if qr_type == "email":
        return _truncate(f"Email to {data['to']}")
    if qr_type == "phone":
        return _truncate(f"Call {data['number']}")
    if qr_type == "sms":
        return _truncate(f"SMS to {data['number']}")
    if qr_type == "vcard":
        name = " ".join(p for p in (data.get("first_name"), data.get("last_name")) if p)
        return _truncate(f"Contact: {name}")
    return _truncate(build_payload(qr_type, data))
