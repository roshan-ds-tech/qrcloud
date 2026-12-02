"""POST /qr - generate a QR code and store it in S3 (+ metadata in DynamoDB).

Flow: verify user -> validate input -> check quota -> render PNG/SVG ->
upload to S3 -> save metadata -> return a short-lived presigned URL.
"""

import time
from datetime import UTC, datetime

from common import aws, store
from common.config import get_settings
from common.errors import QuotaExceededError
from common.http import api_handler, get_user_id, parse_json_body
from common.ids import new_id
from common.logger import get_logger
from common.metrics import emit
from common.payloads import build_preview
from common.qr_render import render
from common.responses import ok
from common.validators import validate_request

log = get_logger("generate_qr")


@api_handler("generate_qr")
def handler(event, context):
    user_id = get_user_id(event)
    req = validate_request(parse_json_body(event))
    settings = get_settings()

    if store.count_for_user(user_id) >= settings.max_items_per_user:
        raise QuotaExceededError(
            f"You can store up to {settings.max_items_per_user} QR codes. "
            "Delete some to create new ones."
        )

    image = render(req.payload, req.options)
    qr_id = new_id()
    key = aws.object_key(user_id, qr_id, image.extension)
    now = time.time()

    item = {
        "userId": user_id,
        "qrId": qr_id,
        "type": req.type,
        "title": req.title,
        "payloadPreview": build_preview(req.type, req.data),
        "options": req.options,
        "s3Key": key,
        "contentType": image.content_type,
        "sizeBytes": len(image.data),
        "createdAt": datetime.fromtimestamp(now, UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "expiresAt": int(now) + settings.ttl_days * 86400,
    }

    aws.put_image(key, image.data, image.content_type, req.type)
    try:
        store.put(item)
    except Exception:
        # Compensate: never leave an image in S3 without its database record.
        log.error("metadata_write_failed", exc_info=True, qrId=qr_id)
        aws.delete_image(key)
        raise

    emit("QRGenerated", 1, "Count", Type=req.type)
    body = store.to_public(item)
    body.update(
        url=aws.presign_get(key, settings.presign_seconds),
        expiresIn=settings.presign_seconds,
        warnings=image.warnings,
    )
    return ok(201, body)
