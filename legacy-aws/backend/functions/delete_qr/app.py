"""DELETE /qr/{qrId} - remove the image from S3 and the record from DynamoDB."""

from common import aws, store
from common.errors import NotFoundError
from common.http import api_handler, get_user_id, path_qr_id
from common.responses import no_content


@api_handler("delete_qr")
def handler(event, context):
    user_id = get_user_id(event)
    qr_id = path_qr_id(event)

    item = store.get(user_id, qr_id)
    if item is None:
        raise NotFoundError("QR code not found")

    # Image first, then record: if the second step fails, the record still exists,
    # so the user can simply retry the delete (S3 delete is idempotent).
    aws.delete_image(item["s3Key"])
    store.delete(user_id, qr_id)
    return no_content()
