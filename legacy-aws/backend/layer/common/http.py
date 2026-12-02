"""Request helpers for API Gateway HTTP API (payload v2.0) events.

The ``api_handler`` decorator gives every function the same behaviour:
  * known errors (AppError) -> the standard JSON error response,
  * unexpected errors -> 500 with no internal details leaked,
  * one structured log line per request: route, user, status, duration.
"""

import base64
import binascii
import functools
import json
import re
import time
from collections.abc import Callable
from typing import Any

from common.errors import (
    AppError,
    NotFoundError,
    PayloadTooLargeError,
    UnauthorizedError,
    ValidationError,
)
from common.ids import is_valid_id
from common.logger import get_logger
from common.responses import error

MAX_BODY_BYTES = 8 * 1024
# Cognito "sub" values are UUIDs. Being strict here also keeps S3 keys safe.
_USER_ID = re.compile(r"^[A-Za-z0-9-]{1,128}$")

Event = dict[str, Any]
Response = dict[str, Any]


def get_user_id(event: Event) -> str:
    """The caller's id, taken ONLY from the JWT that API Gateway already verified."""
    try:
        sub = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    except (KeyError, TypeError):
        raise UnauthorizedError("Sign in to continue") from None
    if not isinstance(sub, str) or not _USER_ID.match(sub):
        raise UnauthorizedError("Sign in to continue")
    return sub


def parse_json_body(event: Event, required: bool = True) -> Any:
    raw = event.get("body")
    if raw is None or raw == "":
        if required:
            raise ValidationError("Request body is required")
        return {}
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except (binascii.Error, UnicodeDecodeError):
            raise ValidationError("Request body must be UTF-8 JSON") from None
    if len(raw.encode("utf-8")) > MAX_BODY_BYTES:
        raise PayloadTooLargeError(f"Request body must be at most {MAX_BODY_BYTES} bytes")
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        raise ValidationError("Request body must be valid JSON") from None


def path_qr_id(event: Event) -> str:
    qr_id = (event.get("pathParameters") or {}).get("qrId", "")
    # A malformed id can never exist, so answer exactly like a missing one.
    if not is_valid_id(qr_id):
        raise NotFoundError("QR code not found")
    return qr_id


def query_param(event: Event, name: str) -> str | None:
    return (event.get("queryStringParameters") or {}).get(name)


def int_param(value: Any, name: str, default: int, lo: int, hi: int) -> int:
    if value is None or value == "":
        return default
    try:
        number = int(value)
        if isinstance(value, bool) or (isinstance(value, float) and not value.is_integer()):
            raise ValueError
    except (TypeError, ValueError):
        number = None
    if number is None or not lo <= number <= hi:
        raise ValidationError(
            "Request is invalid",
            [{"field": name, "message": f"must be an integer between {lo} and {hi}"}],
        )
    return number


def api_handler(name: str) -> Callable[[Callable[[Event, Any], Response]], Callable]:
    log = get_logger(name)

    def decorator(func: Callable[[Event, Any], Response]) -> Callable[[Event, Any], Response]:
        @functools.wraps(func)
        def wrapper(event: Event, context: Any) -> Response:
            started = time.perf_counter()
            ctx = event.get("requestContext") or {}
            fields: dict[str, Any] = {
                "requestId": getattr(context, "aws_request_id", None) or ctx.get("requestId"),
                "route": event.get("routeKey"),
            }
            try:
                fields["userId"] = get_user_id(event)
            except AppError:
                pass
            try:
                response = func(event, context)
            except AppError as exc:
                response = error(exc.status, exc.code, exc.message, exc.details)
                fields["errorCode"] = exc.code
            except Exception:
                log.error("unhandled_error", exc_info=True, **fields)
                response = error(500, "INTERNAL_ERROR", "Something went wrong. Please try again.")
                fields["errorCode"] = "INTERNAL_ERROR"
            fields["status"] = response["statusCode"]
            fields["durationMs"] = round((time.perf_counter() - started) * 1000, 1)
            log.info("request", **fields)
            return response

        return wrapper

    return decorator
