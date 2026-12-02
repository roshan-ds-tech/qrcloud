"""GET /qr/{qrId}[?download=1] - one QR code with a presigned view or download URL."""

from common import aws, store
from common.config import get_settings
from common.errors import NotFoundError
from common.http import api_handler, get_user_id, path_qr_id, query_param
from common.responses import ok


@api_handler("get_qr")
def handler(event, context):
    user_id = get_user_id(event)
    qr_id = path_qr_id(event)

    # The lookup key includes the caller's own userId, so another user's QR code
    # simply "does not exist" for them (404, not 403: we don't confirm it exists).
    item = store.get(user_id, qr_id)
    if item is None:
        raise NotFoundError("QR code not found")

    download_name = None
    if query_param(event, "download") in ("1", "true"):
        ext = item["s3Key"].rsplit(".", 1)[-1]
        download_name = f"{aws.safe_filename(item.get('title', ''), qr_id)}.{ext}"

    seconds = get_settings().presign_seconds
    body = store.to_public(item)
    body.update(url=aws.presign_get(item["s3Key"], seconds, download_name), expiresIn=seconds)
    return ok(200, body)
