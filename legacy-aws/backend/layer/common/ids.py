"""Time-sortable unique IDs (ULID format, Crockford base32, 26 chars).

Used as the DynamoDB sort key so a user's QR codes list newest-first with a
plain Query (ScanIndexForward=False), without an extra index.
"""

import secrets
import time

_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _encode(value: int, length: int) -> str:
    chars = []
    for _ in range(length):
        value, rem = divmod(value, 32)
        chars.append(_ALPHABET[rem])
    return "".join(reversed(chars))


def new_id(now_ms: int | None = None) -> str:
    """48-bit millisecond timestamp + 80 random bits."""
    ts = int(time.time() * 1000) if now_ms is None else now_ms
    return _encode(ts, 10) + _encode(secrets.randbits(80), 16)


def is_valid_id(value: str) -> bool:
    return len(value) == 26 and all(ch in _ALPHABET for ch in value)
