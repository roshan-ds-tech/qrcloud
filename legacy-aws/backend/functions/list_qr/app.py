"""GET /qr?limit=20&nextToken=... - the caller's QR codes, newest first."""

from common import aws, store
from common.config import get_settings
from common.http import api_handler, get_user_id, int_param, query_param
from common.responses import ok


@api_handler("list_qr")
def handler(event, context):
    user_id = get_user_id(event)
    limit = int_param(query_param(event, "limit"), "limit", default=20, lo=1, hi=50)
    token = query_param(event, "nextToken")
    start_key = store.decode_token(token, user_id) if token else None

    items, last_key = store.list_page(user_id, limit, start_key)
    seconds = get_settings().presign_seconds
    result = []
    for item in items:
        public = store.to_public(item)
        # Presigning is a local signature calculation: no extra network call per item.
        public["thumbUrl"] = aws.presign_get(item["s3Key"], seconds)
        result.append(public)

    return ok(200, {"items": result, "nextToken": store.encode_token(last_key)})
