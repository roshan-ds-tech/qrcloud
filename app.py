"""QRCloud API - one serverless function on Vercel (Python + Flask).

Vercel detects this file (app.py exporting ``app``) and runs it as a function;
the website in public/ is served separately from Vercel's CDN.

Vercel runs this file on demand: no server to manage, it scales automatically
and costs nothing while idle. Every request flows like this:

    browser --HTTPS--> Vercel function (this file)
                          |-- Supabase Auth     : who is calling?
                          |-- segno             : draw the QR code
                          |-- Supabase Storage  : save the image (private bucket)
                          '-- Supabase Postgres : save the metadata

Routes (all JSON):
    GET    /api/config              public settings the browser needs to sign in
    POST   /api/signup              create an account
    POST   /api/qr                  generate + store a QR code
    GET    /api/qr                  list my QR codes (newest first, paginated)
    GET    /api/qr/<id>             one QR code (?download=1 for a download link)
    POST   /api/qr/<id>/share       time-limited public link
    DELETE /api/qr/<id>             delete image + record
    GET    /api/stats               counts by type, storage used
    GET    /api/me                  who am I, and am I an admin?
    POST   /api/session             note a sign-in in the activity log
    GET    /api/cleanup             daily cron job: delete expired QR codes

Admin routes (only for accounts whose app_metadata.role is "admin"):
    GET    /api/admin/overview      totals, 30-day trends, type mix, busiest hours
    GET    /api/admin/activity      everything that happened, newest first
    GET    /api/admin/users         every account with its code count
    POST   /api/admin/users         create an account
    GET    /api/admin/users/<id>    one account: its codes and its activity
    PATCH  /api/admin/users/<id>    suspend / restore, make admin, set password
    DELETE /api/admin/users/<id>    delete the account, its codes and images
    GET    /api/admin/codes         every code from every user (filter, search)
    GET    /api/admin/codes/<id>    view / download link for any code
    POST   /api/admin/codes/delete  delete codes by id
    POST   /api/admin/cleanup       run the cleanup job now

The React website (frontend/, built into public/) is served from here too, see
``website()`` at the bottom; Vercel's CDN caches its asset files.
"""

import os
import re
import sys
import time
from datetime import UTC, datetime, timedelta

from flask import Flask, g, jsonify, request, send_from_directory

# Make the shared "common" package next to this file importable on Vercel and locally.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import supabase as cloud  # noqa: E402
from common.config import get_settings  # noqa: E402
from common.errors import (  # noqa: E402
    AppError,
    ForbiddenError,
    NotFoundError,
    QuotaExceededError,
    UnauthorizedError,
    ValidationError,
)
from common.ids import is_valid_id, new_id  # noqa: E402
from common.payloads import build_preview  # noqa: E402
from common.qr_render import render  # noqa: E402
from common.validators import QR_TYPES, validate_request  # noqa: E402

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024  # reject request bodies over 8 KB (413)

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
FOREVER = "876000h"  # "suspended" = banned for 100 years
SHARE_MIN, SHARE_MAX, SHARE_DEFAULT = 5, 7 * 24 * 60, 60  # minutes


# ----------------------------------------------------------------- helpers


def parse_ts(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


def is_banned(user: dict) -> bool:
    until = parse_ts(user.get("banned_until"))
    return bool(until and until > datetime.now(UTC))


def is_admin(user: dict) -> bool:
    # app_metadata can only be changed with the server's secret key, never by the user.
    return (user.get("app_metadata") or {}).get("role") == "admin"


def current_account() -> dict:
    """The caller's account, taken ONLY from their verified login token."""
    if getattr(g, "account", None):
        return g.account
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer ") or len(header) < 20:
        raise UnauthorizedError("Sign in to continue")
    user = cloud.user_from_token(header.removeprefix("Bearer ").strip())
    if is_banned(user):
        raise ForbiddenError("This account has been suspended.")
    g.account = user
    return user


def current_user() -> str:
    return current_account()["id"]


def require_admin() -> dict:
    user = current_account()
    if not is_admin(user):
        raise ForbiddenError("Admins only")
    return user


def device() -> str:
    """"Chrome on Mac"-style summary of the browser, for the activity log."""
    ua = request.headers.get("User-Agent", "")
    browser = next(
        (name for key, name in [("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
                                ("Chrome/", "Chrome"), ("Safari/", "Safari")] if key in ua),
        "Browser",
    )
    system = next(
        (name for key, name in [("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"),
                                ("Mac OS", "Mac"), ("Windows", "Windows"), ("Linux", "Linux")]
         if key in ua),
        "",
    )
    return f"{browser} on {system}" if system else browser


def event(action: str, target: str = "", detail: dict | None = None, who: dict | None = None):
    who = who or getattr(g, "account", None) or {}
    return {
        "user_id": who.get("id"),
        "email": who.get("email", ""),
        "action": action,
        "target": target,
        "detail": detail or {},
        "country": request.headers.get("X-Vercel-IP-Country", "")[:2],
    }


def record(*events_or_action, **kwargs):
    """Add lines to the activity log. Never lets a logging problem fail the request.

    record("code.create", qr_id, {...})  or  record([event(...), event(...)])
    """
    first = events_or_action[0]
    rows = first if isinstance(first, list) else [event(*events_or_action, **kwargs)]
    try:
        if rows:
            cloud.log_event(rows)
    except Exception:  # noqa: BLE001
        app.logger.warning("activity_log_failed")


def json_body(required: bool = True) -> dict:
    body = request.get_json(silent=True)
    if body is None:
        if required:
            raise ValidationError("Request body must be valid JSON")
        body = {}
    if not isinstance(body, dict):
        raise ValidationError("Request body must be a JSON object")
    return body


def int_value(value, name: str, default: int, lo: int, hi: int) -> int:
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


def find_qr(user_id: str, qr_id: str) -> dict:
    # Lookups always include the caller's own user_id, so another user's QR code
    # simply "does not exist" for them (404, never 403).
    row = cloud.get(user_id, qr_id) if is_valid_id(qr_id) else None
    if row is None:
        raise NotFoundError("QR code not found")
    return row


def to_public(row: dict) -> dict:
    """Database row -> API shape (no user_id, no storage path)."""
    return {
        "qrId": row["id"],
        "type": row["type"],
        "title": row["title"],
        "payloadPreview": row["payload_preview"],
        "options": row["options"],
        "contentType": row["content_type"],
        "sizeBytes": row["size_bytes"],
        "createdAt": row["created_at"],
        "expiresAt": row["expires_at"],
    }


def safe_filename(name: str, fallback: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 _.-]+", "", name).strip(" .")[:60]
    return cleaned or fallback


def iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


# ------------------------------------------------------------ error handling


@app.errorhandler(AppError)
def handle_app_error(exc: AppError):
    payload = {"code": exc.code, "message": exc.message}
    if exc.details:
        payload["details"] = exc.details
    return jsonify(error=payload), exc.status


@app.errorhandler(413)
def handle_too_large(_exc):
    return jsonify(error={"code": "PAYLOAD_TOO_LARGE", "message": "Request is too large"}), 413


@app.errorhandler(404)
def handle_not_found(_exc):
    return jsonify(error={"code": "NOT_FOUND", "message": "No such API route"}), 404


@app.errorhandler(405)
def handle_bad_method(_exc):
    return jsonify(error={"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}), 405


@app.errorhandler(Exception)
def handle_unexpected(exc: Exception):
    app.logger.exception("unhandled_error")  # full trace goes to Vercel logs only
    return jsonify(error={"code": "INTERNAL_ERROR", "message": "Something went wrong."}), 500


@app.before_request
def start_timer():
    request.started = time.perf_counter()


@app.after_request
def log_and_secure(response):
    # One structured log line per request. Never log bodies: they may hold passwords.
    took = round((time.perf_counter() - getattr(request, "started", time.perf_counter())) * 1000)
    print(
        f'{{"route":"{request.method} {request.path}","status":{response.status_code},'
        f'"durationMs":{took}}}'
    )
    response.headers.setdefault("Cache-Control", "no-store")
    if request.path.startswith("/api/") or response.mimetype == "text/html":
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


# -------------------------------------------------------------------- routes

PUBLIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")


@app.get("/api/health")
def health():
    return jsonify(ok=True)


@app.get("/api/config")
def public_config():
    # The publishable key is designed to be public; the secret key never leaves the server.
    s = get_settings()
    return jsonify(supabaseUrl=s.supabase_url, supabaseKey=s.supabase_public_key)


@app.post("/api/signup")
def signup():
    body = json_body()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    details = []
    if not EMAIL.match(email) or len(email) > 254:
        details.append({"field": "email", "message": "must be a valid e-mail address"})
    if not 8 <= len(password) <= 72:
        details.append({"field": "password", "message": "must be 8 to 72 characters"})
    if details:
        raise ValidationError("Request is invalid", details)
    user = cloud.create_user(email, password)
    record("account.signup", user.get("id", ""), {"device": device()},
           who={"id": user.get("id"), "email": email})
    return jsonify(email=email), 201


@app.post("/api/qr")
def generate_qr():
    user_id = current_user()
    req = validate_request(json_body())
    settings = get_settings()

    if cloud.count_for_user(user_id) >= settings.max_items_per_user:
        raise QuotaExceededError(
            f"You can store up to {settings.max_items_per_user} QR codes. "
            "Delete some to create new ones."
        )

    image = render(req.payload, req.options)
    qr_id = new_id()
    path = f"{user_id}/{qr_id}.{image.extension}"  # one "folder" per user
    now = datetime.now(UTC)
    row = {
        "id": qr_id,
        "user_id": user_id,
        "type": req.type,
        "title": req.title,
        "payload_preview": build_preview(req.type, req.data),  # Wi-Fi passwords masked
        "options": req.options,
        "storage_path": path,
        "content_type": image.content_type,
        "size_bytes": len(image.data),
        "created_at": iso(now),
        "expires_at": iso(now + timedelta(days=settings.ttl_days)),
    }

    cloud.upload(path, image.data, image.content_type)
    try:
        cloud.insert(row)
    except Exception:
        cloud.delete_files([path])  # never leave an image without its database record
        raise

    record("code.create", qr_id, {"type": req.type, "title": req.title})
    body = to_public(row)
    body.update(
        url=cloud.signed_url(path, settings.signed_url_seconds),
        expiresIn=settings.signed_url_seconds,
        warnings=image.warnings,
    )
    return jsonify(body), 201


@app.get("/api/qr")
def list_qr():
    user_id = current_user()
    limit = int_value(request.args.get("limit"), "limit", 20, 1, 50)
    token = request.args.get("nextToken")
    if token and not is_valid_id(token):
        raise ValidationError(
            "Request is invalid", [{"field": "nextToken", "message": "is not a valid token"}]
        )

    rows = cloud.list_page(user_id, limit, token)
    seconds = get_settings().signed_url_seconds
    urls = cloud.signed_urls([r["storage_path"] for r in rows], seconds)
    items = [{**to_public(r), "thumbUrl": urls.get(r["storage_path"])} for r in rows]
    next_token = rows[-1]["id"] if len(rows) == limit else None
    return jsonify(items=items, nextToken=next_token)


@app.get("/api/qr/<qr_id>")
def get_qr(qr_id: str):
    row = find_qr(current_user(), qr_id)
    download_name = None
    if request.args.get("download") in ("1", "true"):
        ext = row["storage_path"].rsplit(".", 1)[-1]
        download_name = f"{safe_filename(row['title'], qr_id)}.{ext}"
        record("code.download", qr_id, {"type": row["type"], "title": row["title"]})
    seconds = get_settings().signed_url_seconds
    body = to_public(row)
    body.update(
        url=cloud.signed_url(row["storage_path"], seconds, download_name), expiresIn=seconds
    )
    return jsonify(body)


@app.post("/api/qr/<qr_id>/share")
def share_qr(qr_id: str):
    user_id = current_user()
    minutes = int_value(
        json_body(required=False).get("minutes"), "minutes", SHARE_DEFAULT, SHARE_MIN, SHARE_MAX
    )
    row = find_qr(user_id, qr_id)
    record("code.share", qr_id, {"type": row["type"], "title": row["title"], "minutes": minutes})
    return jsonify(
        qrId=qr_id,
        shareUrl=cloud.signed_url(row["storage_path"], minutes * 60),
        expiresAt=iso(datetime.now(UTC) + timedelta(minutes=minutes)),
        minutes=minutes,
    )


@app.delete("/api/qr/<qr_id>")
def delete_qr(qr_id: str):
    user_id = current_user()
    row = find_qr(user_id, qr_id)
    # Image first, then record: if the second step fails the user can simply retry.
    cloud.delete_files([row["storage_path"]])
    cloud.delete_row(user_id, qr_id)
    record("code.delete", qr_id, {"type": row["type"], "title": row["title"]})
    return "", 204


@app.get("/api/stats")
def stats():
    rows = cloud.stats_rows(current_user())
    by_type = dict.fromkeys(QR_TYPES, 0)
    for r in rows:
        by_type[r["type"]] = by_type.get(r["type"], 0) + 1
    return jsonify(
        total=len(rows), byType=by_type, bytes=sum(int(r.get("size_bytes") or 0) for r in rows)
    )


@app.get("/api/me")
def me():
    user = current_account()
    return jsonify(
        id=user["id"], email=user.get("email", ""), isAdmin=is_admin(user),
        createdAt=user.get("created_at"),
    )


@app.post("/api/session")
def note_sign_in():
    """The browser signs in with Supabase directly, then calls this so it shows in the log."""
    current_account()
    record("account.login", detail={"device": device()})
    return "", 204


def run_cleanup(who: dict) -> int:
    rows = cloud.expired_rows()
    cloud.delete_files([r["storage_path"] for r in rows])
    cloud.delete_rows([r["id"] for r in rows])
    cloud.delete_old_activity(iso(datetime.now(UTC) - timedelta(days=90)))
    record("system.cleanup", detail={"deleted": len(rows)}, who=who)
    return len(rows)


@app.get("/api/cleanup")
def cleanup():
    """Run daily by Vercel Cron (see vercel.json). Vercel sends the CRON_SECRET."""
    secret = get_settings().cron_secret
    if not secret or request.headers.get("Authorization") != f"Bearer {secret}":
        raise UnauthorizedError("Not allowed")
    return jsonify(deleted=run_cleanup({"email": "Daily cleanup"}))


# --------------------------------------------------------------------- admin
#
# Every route below starts with require_admin(). Admins can see and manage all
# accounts and codes; everything they change is written to the activity log.


def user_summary(user: dict, counts: dict | None = None) -> dict:
    mine = (counts or {}).get(user["id"], {})
    return {
        "id": user["id"],
        "email": user.get("email", ""),
        "createdAt": user.get("created_at"),
        "lastSignInAt": user.get("last_sign_in_at"),
        "isAdmin": is_admin(user),
        "banned": is_banned(user),
        "codes": mine.get("codes", 0),
        "bytes": mine.get("bytes", 0),
        "lastCodeAt": mine.get("last"),
    }


def code_counts() -> dict:
    counts: dict[str, dict] = {}
    for r in cloud.all_codes("user_id,size_bytes,created_at"):
        c = counts.setdefault(r["user_id"], {"codes": 0, "bytes": 0, "last": None})
        c["codes"] += 1
        c["bytes"] += int(r.get("size_bytes") or 0)
        c["last"] = max(c["last"] or "", r["created_at"])
    return counts


def find_user(user_id: str) -> dict:
    user = cloud.get_user(user_id) if UUID.match(user_id) else None
    if user is None:
        raise NotFoundError("User not found")
    return user


def admin_code(row: dict, emails: dict, url: str | None = None) -> dict:
    return {**to_public(row), "userId": row["user_id"],
            "ownerEmail": emails.get(row["user_id"], ""), "thumbUrl": url}


@app.get("/api/admin/overview")
def admin_overview():
    require_admin()
    settings = get_settings()
    # The browser sends its time-zone offset so "today" and "busiest hour" are local.
    shift = timedelta(minutes=-int_value(request.args.get("tz"), "tz", 0, -840, 840))
    now = datetime.now(UTC)
    today = (now + shift).date()
    keys = [(today - timedelta(days=i)).isoformat() for i in range(29, -1, -1)]
    days = {k: {"date": k, "codes": 0, "signups": 0, "events": 0} for k in keys}

    def day(ts: datetime) -> str:
        return (ts + shift).date().isoformat()

    users = cloud.list_users()
    week_ago = now - timedelta(days=7)
    for u in users:
        created = parse_ts(u.get("created_at"))
        if created and day(created) in days:
            days[day(created)]["signups"] += 1

    codes = cloud.all_codes("user_id,type,size_bytes,created_at")
    by_type = dict.fromkeys(QR_TYPES, 0)
    per_user: dict[str, int] = {}
    for r in codes:
        by_type[r["type"]] = by_type.get(r["type"], 0) + 1
        per_user[r["user_id"]] = per_user.get(r["user_id"], 0) + 1
        d = day(parse_ts(r["created_at"]))
        if d in days:
            days[d]["codes"] += 1

    heatmap = [[0] * 24 for _ in range(7)]  # [Monday..Sunday][hour]
    events = cloud.activity_since(iso(now - timedelta(days=30)))
    actions: dict[str, int] = {}
    for e in events:
        local = parse_ts(e["created_at"]) + shift
        heatmap[local.weekday()][local.hour] += 1
        actions[e["action"]] = actions.get(e["action"], 0) + 1
        if local.date().isoformat() in days:
            days[local.date().isoformat()]["events"] += 1

    emails = {u["id"]: u.get("email", "") for u in users}
    top = sorted(per_user.items(), key=lambda kv: kv[1], reverse=True)[:5]
    return jsonify(
        totals={
            "users": len(users),
            "newUsers7d": sum(
                1 for u in users if (parse_ts(u.get("created_at")) or now) > week_ago
            ),
            "activeUsers7d": sum(
                1 for u in users if (parse_ts(u.get("last_sign_in_at")) or week_ago) > week_ago
            ),
            "admins": sum(1 for u in users if is_admin(u)),
            "suspended": sum(1 for u in users if is_banned(u)),
            "codes": len(codes),
            "codes7d": sum(1 for r in codes if parse_ts(r["created_at"]) > week_ago),
            "bytes": sum(int(r.get("size_bytes") or 0) for r in codes),
            "events24h": sum(
                1 for e in events if parse_ts(e["created_at"]) > now - timedelta(days=1)
            ),
        },
        days=list(days.values()),
        byType=by_type,
        actions=actions,
        heatmap=heatmap,
        topUsers=[{"id": uid, "email": emails.get(uid, "(deleted)"), "codes": n} for uid, n in top],
        config={
            "ttlDays": settings.ttl_days,
            "maxItemsPerUser": settings.max_items_per_user,
            "signedUrlSeconds": settings.signed_url_seconds,
            "shareMinutes": [SHARE_MIN, SHARE_MAX],
            "bucket": settings.bucket,
            "maxPayloadChars": settings.max_payload_chars,
        },
    )


@app.get("/api/admin/activity")
def admin_activity():
    require_admin()
    limit = int_value(request.args.get("limit"), "limit", 50, 1, 100)
    before = int_value(request.args.get("before"), "before", 0, 0, 2**62) or None
    action = request.args.get("action") or None
    if action and not re.fullmatch(r"[a-z.]{1,40}", action):
        raise ValidationError("Request is invalid", [{"field": "action", "message": "is invalid"}])
    user_id = request.args.get("user") or None
    if user_id and not UUID.match(user_id):
        raise ValidationError("Request is invalid", [{"field": "user", "message": "is invalid"}])
    rows = cloud.activity_page(limit, before, action, user_id)
    items = [
        {"id": r["id"], "at": r["created_at"], "userId": r["user_id"], "email": r["email"],
         "action": r["action"], "target": r["target"], "detail": r["detail"],
         "country": r["country"]}
        for r in rows
    ]
    return jsonify(items=items, nextToken=rows[-1]["id"] if len(rows) == limit else None)


@app.get("/api/admin/users")
def admin_users():
    require_admin()
    counts = code_counts()
    users = sorted(cloud.list_users(), key=lambda u: u.get("created_at") or "", reverse=True)
    return jsonify(items=[user_summary(u, counts) for u in users])


@app.post("/api/admin/users")
def admin_create_user():
    require_admin()
    body = json_body()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    if not EMAIL.match(email) or not 8 <= len(password) <= 72:
        raise ValidationError("Enter a valid e-mail and a password of 8 to 72 characters.")
    user = cloud.create_user(email, password)
    if body.get("admin") is True:
        user = cloud.update_user(user["id"], {"app_metadata": {"role": "admin"}})
    record("admin.user.create", user["id"], {"email": email, "admin": body.get("admin") is True})
    return jsonify(user_summary(user)), 201


@app.get("/api/admin/users/<user_id>")
def admin_user(user_id: str):
    require_admin()
    user = find_user(user_id)
    rows = cloud.codes_page(200, None, None, user_id, None)
    urls = cloud.signed_urls([r["storage_path"] for r in rows], get_settings().signed_url_seconds)
    emails = {user_id: user.get("email", "")}
    activity = cloud.activity_page(40, None, None, user_id)
    counts = {user_id: {"codes": len(rows), "bytes": sum(r["size_bytes"] for r in rows),
                        "last": rows[0]["created_at"] if rows else None}}
    return jsonify(
        user=user_summary(user, counts),
        codes=[admin_code(r, emails, urls.get(r["storage_path"])) for r in rows],
        activity=[
            {"id": a["id"], "at": a["created_at"], "email": a["email"], "action": a["action"],
             "target": a["target"], "detail": a["detail"], "country": a["country"]}
            for a in activity
        ],
    )


@app.patch("/api/admin/users/<user_id>")
def admin_update_user(user_id: str):
    me = require_admin()
    user = find_user(user_id)
    body = json_body()
    email = user.get("email", "")
    if user_id == me["id"] and ("banned" in body or body.get("admin") is False):
        raise ValidationError("You can't suspend yourself or remove your own admin role.")
    if isinstance(body.get("banned"), bool):
        user = cloud.update_user(user_id, {"ban_duration": FOREVER if body["banned"] else "none"})
        record("admin.user.suspend" if body["banned"] else "admin.user.restore", user_id,
               {"email": email})
    if isinstance(body.get("admin"), bool):
        meta = {**(user.get("app_metadata") or {}), "role": "admin" if body["admin"] else "user"}
        user = cloud.update_user(user_id, {"app_metadata": meta})
        record("admin.user.promote" if body["admin"] else "admin.user.demote", user_id,
               {"email": email})
    if "password" in body:
        password = str(body["password"])
        if not 8 <= len(password) <= 72:
            raise ValidationError("The password must be 8 to 72 characters.")
        user = cloud.update_user(user_id, {"password": password})
        record("admin.user.password", user_id, {"email": email})
    return jsonify(user_summary(user, code_counts()))


@app.delete("/api/admin/users/<user_id>")
def admin_delete_user(user_id: str):
    me = require_admin()
    user = find_user(user_id)
    if user_id == me["id"]:
        raise ValidationError("You can't delete your own account from here.")
    paths = cloud.paths_for_user(user_id)
    for start in range(0, len(paths), 100):
        cloud.delete_files(paths[start:start + 100])
    cloud.delete_rows_for_user(user_id)
    cloud.delete_user(user_id)
    record("admin.user.delete", user_id, {"email": user.get("email", ""), "codes": len(paths)})
    return "", 204


@app.get("/api/admin/codes")
def admin_codes():
    require_admin()
    limit = int_value(request.args.get("limit"), "limit", 30, 1, 60)
    token = request.args.get("nextToken") or None
    type_ = request.args.get("type") or None
    user_id = request.args.get("user") or None
    if (token and not is_valid_id(token)) or (type_ and type_ not in QR_TYPES) or (
        user_id and not UUID.match(user_id)
    ):
        raise ValidationError("Request is invalid")
    search = (request.args.get("q") or "")[:80] or None
    rows = cloud.codes_page(limit, token, type_, user_id, search)
    emails = {u["id"]: u.get("email", "") for u in cloud.list_users()}
    urls = cloud.signed_urls([r["storage_path"] for r in rows], get_settings().signed_url_seconds)
    return jsonify(
        items=[admin_code(r, emails, urls.get(r["storage_path"])) for r in rows],
        nextToken=rows[-1]["id"] if len(rows) == limit else None,
    )


@app.get("/api/admin/codes/<qr_id>")
def admin_code_link(qr_id: str):
    require_admin()
    row = cloud.get_any(qr_id) if is_valid_id(qr_id) else None
    if row is None:
        raise NotFoundError("QR code not found")
    name = None
    if request.args.get("download") in ("1", "true"):
        name = f"{safe_filename(row['title'], qr_id)}.{row['storage_path'].rsplit('.', 1)[-1]}"
    return jsonify(url=cloud.signed_url(row["storage_path"], 300, name))


@app.post("/api/admin/codes/delete")
def admin_delete_codes():
    require_admin()
    ids = json_body().get("ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 100 or not all(
        isinstance(i, str) and is_valid_id(i) for i in ids
    ):
        raise ValidationError("Send 1 to 100 code ids.")
    rows = cloud.get_many(ids)
    cloud.delete_files([r["storage_path"] for r in rows])
    cloud.delete_rows([r["id"] for r in rows])
    record([
        event("admin.code.delete", r["id"],
              {"type": r["type"], "title": r["title"], "ownerId": r["user_id"]})
        for r in rows
    ])
    return jsonify(deleted=len(rows))


@app.post("/api/admin/cleanup")
def admin_cleanup():
    return jsonify(deleted=run_cleanup(require_admin()))


# ------------------------------------------------------------------- website


@app.get("/")
@app.get("/<path:path>")
def website(path: str = ""):
    """Serve the built React app (frontend/ -> public/).

    Real files (JS, CSS, icons) are sent as-is; any other path gets index.html so
    React Router can show the right page (e.g. opening /app/library directly).
    """
    if path.startswith("api/"):
        raise NotFoundError("No such API route")
    index_html = os.path.join(PUBLIC_DIR, "index.html")
    if not os.path.exists(index_html):
        raise NotFoundError("Website not built. Run: cd frontend && npm run build")
    full = os.path.realpath(os.path.join(PUBLIC_DIR, path))
    if path and full.startswith(PUBLIC_DIR + os.sep) and os.path.isfile(full):
        response = send_from_directory(PUBLIC_DIR, path)
        if path.startswith("assets/"):
            # File names contain a content hash, so they can be cached for a year,
            # by browsers and by Vercel's CDN (s-maxage).
            response.headers["Cache-Control"] = (
                "public, max-age=31536000, s-maxage=31536000, immutable"
            )
        return response
    return send_from_directory(PUBLIC_DIR, "index.html", mimetype="text/html")
