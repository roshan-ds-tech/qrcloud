"""DynamoDB Stream handler: delete the S3 image when TTL expires a QR record.

Event-driven cleanup: DynamoDB TTL deletes the expired record -> the table stream
emits a REMOVE event (filtered in template.yaml to TTL deletions only) -> this
function deletes the matching image. The S3 lifecycle rule is a second safety net.

Partial batch responses: only records that failed are retried, not the whole batch.
"""

from common import aws
from common.logger import get_logger

log = get_logger("cleanup_on_expire")


def handler(event, context):
    failures = []
    deleted = 0
    for record in event.get("Records", []):
        dynamodb = record.get("dynamodb", {})
        key = dynamodb.get("OldImage", {}).get("s3Key", {}).get("S")
        if not key or not key.startswith("qr/"):
            log.warning("record_without_s3_key", eventId=record.get("eventID"))
            continue
        try:
            aws.delete_image(key)
            deleted += 1
        except Exception:
            log.error("delete_failed", exc_info=True, eventId=record.get("eventID"))
            failures.append({"itemIdentifier": dynamodb.get("SequenceNumber")})

    log.info("cleanup_done", deleted=deleted, failed=len(failures))
    return {"batchItemFailures": failures}
