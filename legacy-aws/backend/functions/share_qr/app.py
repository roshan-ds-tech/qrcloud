"""POST /qr/{qrId}/share {"minutes": 60} - a time-limited link anyone can open.

The bucket stays private: the link is a presigned URL that stops working after
the chosen time.

Limit: Lambda signs with its role's *temporary* credentials, and a presigned URL
never outlives the credentials that signed it. So links are capped at 12 hours and
can stop working earlier if the function's credentials rotate. Longer links would
need a signing identity with long-term credentials, or a CloudFront signed URL.
"""

import time
from datetime import UTC, datetime

from common import aws, store
from common.errors import NotFoundError, ValidationError
from common.http import api_handler, get_user_id, int_param, parse_json_body, path_qr_id
from common.responses import ok

MIN_MINUTES, MAX_MINUTES, DEFAULT_MINUTES = 5, 12 * 60, 60


@api_handler("share_qr")
def handler(event, context):
    user_id = get_user_id(event)
    qr_id = path_qr_id(event)
    body = parse_json_body(event, required=False)
    if not isinstance(body, dict):
        raise ValidationError("Request body must be a JSON object")
    minutes = int_param(body.get("minutes"), "minutes", DEFAULT_MINUTES, MIN_MINUTES, MAX_MINUTES)

    item = store.get(user_id, qr_id)
    if item is None:
        raise NotFoundError("QR code not found")

    seconds = minutes * 60
    expires_at = datetime.fromtimestamp(time.time() + seconds, UTC)
    return ok(
        200,
        {
            "qrId": qr_id,
            "shareUrl": aws.presign_get(item["s3Key"], seconds),
            "expiresAt": expires_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "minutes": minutes,
        },
    )
