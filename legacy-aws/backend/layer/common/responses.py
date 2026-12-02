"""Helpers that build API Gateway HTTP API (payload format 2.0) responses."""

import json
from typing import Any

from common.config import get_settings


def _headers(content_type: str = "application/json") -> dict[str, str]:
    return {
        "Content-Type": content_type,
        "Access-Control-Allow-Origin": get_settings().allowed_origin,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    }


def ok(status: int, body: Any) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": _headers(),
        "body": json.dumps(body, separators=(",", ":"), default=str),
    }


def no_content() -> dict[str, Any]:
    return {"statusCode": 204, "headers": _headers(), "body": ""}


def error(
    status: int, code: str, message: str, details: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": code, "message": message}
    if details:
        payload["details"] = details
    return ok(status, {"error": payload})
