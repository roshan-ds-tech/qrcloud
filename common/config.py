"""Runtime configuration, read from environment variables.

On Vercel these are set in the project settings (the Supabase integration adds the
SUPABASE_* ones automatically). Values are read on every call to ``get_settings()``
so tests can change env vars freely.
"""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_secret_key: str  # server-only key: full access, never sent to the browser
    supabase_public_key: str  # browser-safe key, used only for sign-in
    bucket: str
    max_payload_chars: int
    signed_url_seconds: int
    ttl_days: int
    max_items_per_user: int
    cron_secret: str


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"Environment variable {name} must be an integer, got {raw!r}") from exc


def _first(*names: str) -> str:
    """The first env var that is set (the Supabase integration uses several names)."""
    for name in names:
        value = os.environ.get(name)
        if value:
            return value
    return ""


def get_settings() -> Settings:
    return Settings(
        supabase_url=_first("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL").rstrip("/"),
        supabase_secret_key=_first("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"),
        supabase_public_key=_first(
            "SUPABASE_PUBLISHABLE_KEY",
            "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
            "SUPABASE_ANON_KEY",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        ),
        bucket=os.environ.get("QR_BUCKET", "qr-codes"),
        max_payload_chars=_int("MAX_PAYLOAD_CHARS", 1000),
        signed_url_seconds=_int("SIGNED_URL_SECONDS", 900),
        ttl_days=_int("TTL_DAYS", 90),
        max_items_per_user=_int("MAX_ITEMS_PER_USER", 200),
        cron_secret=os.environ.get("CRON_SECRET", ""),
    )
