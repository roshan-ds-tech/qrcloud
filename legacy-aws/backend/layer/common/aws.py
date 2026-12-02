"""AWS SDK clients and S3 helpers.

Clients are created once per Lambda container (on first use) and reused across
invocations, which keeps warm requests fast. ``reset_clients()`` exists for tests.

boto3 is provided by the Lambda Python runtime, so it is not packaged in the layer.
"""

import functools
import re
from typing import Any

import boto3
from botocore.config import Config

from common.config import get_settings

_SAFE_FILENAME = re.compile(r"[^A-Za-z0-9 _.-]+")


@functools.cache
def s3_client() -> Any:
    # SigV4 signing works in every region (older regions default to SigV2 URLs).
    return boto3.client("s3", config=Config(signature_version="s3v4", retries={"mode": "standard"}))


@functools.cache
def table() -> Any:
    return boto3.resource("dynamodb").Table(get_settings().table_name)


def reset_clients() -> None:
    s3_client.cache_clear()
    table.cache_clear()


def object_key(user_id: str, qr_id: str, extension: str) -> str:
    """Per-user prefix keeps every user's images in their own 'folder'."""
    return f"qr/{user_id}/{qr_id}.{extension}"


def safe_filename(name: str, fallback: str) -> str:
    cleaned = _SAFE_FILENAME.sub("", name).strip(" .")[:60]
    return cleaned or fallback


def presign_get(key: str, expires_in: int, download_name: str | None = None) -> str:
    """Time-limited GET URL for a private object.

    With ``download_name`` the browser saves the file instead of displaying it.
    """
    params: dict[str, Any] = {"Bucket": get_settings().qr_bucket, "Key": key}
    if download_name:
        params["ResponseContentDisposition"] = f'attachment; filename="{download_name}"'
    return s3_client().generate_presigned_url("get_object", Params=params, ExpiresIn=expires_in)


def put_image(key: str, data: bytes, content_type: str, qr_type: str) -> None:
    s3_client().put_object(
        Bucket=get_settings().qr_bucket,
        Key=key,
        Body=data,
        ContentType=content_type,
        CacheControl="private, max-age=0",
        ServerSideEncryption="AES256",
        Metadata={"qr-type": qr_type},
    )


def delete_image(key: str) -> None:
    # S3 DeleteObject succeeds even if the key does not exist (idempotent).
    s3_client().delete_object(Bucket=get_settings().qr_bucket, Key=key)
