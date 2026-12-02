"""DynamoDB access for QR metadata.

Table layout: partition key ``userId`` (Cognito ``sub``), sort key ``qrId`` (ULID).
Every query is scoped to one user's partition, so a user can never read another
user's items: the partition key always comes from the verified login token.
"""

import base64
import binascii
import json
import time
from decimal import Decimal
from typing import Any

from boto3.dynamodb.conditions import Key

from common.aws import table
from common.errors import ValidationError

PUBLIC_FIELDS = (
    "qrId",
    "type",
    "title",
    "payloadPreview",
    "options",
    "contentType",
    "sizeBytes",
    "createdAt",
    "expiresAt",
)


def _plain(value: Any) -> Any:
    """DynamoDB returns numbers as Decimal; convert them for JSON."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return value


def to_public(item: dict[str, Any]) -> dict[str, Any]:
    """The fields safe to return to the browser (no userId, no S3 key)."""
    return {k: _plain(item[k]) for k in PUBLIC_FIELDS if k in item}


def is_expired(item: dict[str, Any], now: float | None = None) -> bool:
    # DynamoDB TTL deletes lazily (can be ~48 h late), so check expiry on read too.
    expires_at = item.get("expiresAt")
    return expires_at is not None and int(expires_at) <= int(now or time.time())


def put(item: dict[str, Any]) -> None:
    # The condition guards against overwriting an existing record with the same key.
    table().put_item(Item=item, ConditionExpression="attribute_not_exists(qrId)")


def get(user_id: str, qr_id: str) -> dict[str, Any] | None:
    item = table().get_item(Key={"userId": user_id, "qrId": qr_id}).get("Item")
    if item is None or is_expired(item):
        return None
    return item


def delete(user_id: str, qr_id: str) -> None:
    table().delete_item(Key={"userId": user_id, "qrId": qr_id})


def count_for_user(user_id: str) -> int:
    total, kwargs = 0, {"KeyConditionExpression": Key("userId").eq(user_id), "Select": "COUNT"}
    while True:
        page = table().query(**kwargs)
        total += page["Count"]
        if "LastEvaluatedKey" not in page:
            return total
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def encode_token(last_key: dict[str, Any] | None) -> str | None:
    if not last_key:
        return None
    raw = json.dumps(_plain(last_key), separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_token(token: str, user_id: str) -> dict[str, Any]:
    """Decode a pagination token and make sure it belongs to the caller."""
    try:
        padded = token + "=" * (-len(token) % 4)
        key = json.loads(base64.urlsafe_b64decode(padded.encode()))
    except (ValueError, binascii.Error, UnicodeDecodeError):
        key = None
    if (
        not isinstance(key, dict)
        or set(key) != {"userId", "qrId"}
        or key["userId"] != user_id
        or not isinstance(key["qrId"], str)
    ):
        raise ValidationError(
            "Request is invalid", [{"field": "nextToken", "message": "is not a valid token"}]
        )
    return key


def list_page(
    user_id: str, limit: int, start_key: dict[str, Any] | None
) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """One page of the user's items, newest first."""
    kwargs: dict[str, Any] = {
        "KeyConditionExpression": Key("userId").eq(user_id),
        "ScanIndexForward": False,  # ULIDs sort by time, so this is newest first
        "Limit": limit,
    }
    if start_key:
        kwargs["ExclusiveStartKey"] = start_key
    page = table().query(**kwargs)
    items = [i for i in page.get("Items", []) if not is_expired(i)]
    return items, page.get("LastEvaluatedKey")


def all_for_stats(user_id: str) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    kwargs: dict[str, Any] = {
        "KeyConditionExpression": Key("userId").eq(user_id),
        "ProjectionExpression": "#t, sizeBytes, expiresAt",
        "ExpressionAttributeNames": {"#t": "type"},  # "type" is a DynamoDB reserved word
    }
    while True:
        page = table().query(**kwargs)
        items.extend(i for i in page.get("Items", []) if not is_expired(i))
        if "LastEvaluatedKey" not in page:
            return items
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
