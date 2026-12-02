"""GET /stats - how many QR codes the caller has, by type, and storage used."""

from common import store
from common.http import api_handler, get_user_id
from common.responses import ok
from common.validators import QR_TYPES


@api_handler("stats")
def handler(event, context):
    user_id = get_user_id(event)
    items = store.all_for_stats(user_id)

    by_type = dict.fromkeys(QR_TYPES, 0)
    total_bytes = 0
    for item in items:
        by_type[item["type"]] = by_type.get(item["type"], 0) + 1
        total_bytes += int(item.get("sizeBytes", 0))

    return ok(200, {"total": len(items), "byType": by_type, "bytes": total_bytes})
