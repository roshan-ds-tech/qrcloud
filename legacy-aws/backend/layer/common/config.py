"""Runtime configuration, read from Lambda environment variables.

Values are read on every call to ``get_settings()`` so tests can change env vars
freely. Nothing secret lives here: bucket and table names come from the SAM template.
"""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    qr_bucket: str
    table_name: str
    allowed_origin: str
    max_payload_chars: int
    presign_seconds: int
    ttl_days: int
    max_items_per_user: int
    log_level: str


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"Environment variable {name} must be an integer, got {raw!r}") from exc


def get_settings() -> Settings:
    return Settings(
        qr_bucket=os.environ.get("QR_BUCKET", ""),
        table_name=os.environ.get("TABLE_NAME", ""),
        allowed_origin=os.environ.get("ALLOWED_ORIGIN", "*"),
        max_payload_chars=_int("MAX_PAYLOAD_CHARS", 1000),
        presign_seconds=_int("PRESIGN_SECONDS", 900),
        ttl_days=_int("TTL_DAYS", 90),
        max_items_per_user=_int("MAX_ITEMS_PER_USER", 200),
        log_level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    )
