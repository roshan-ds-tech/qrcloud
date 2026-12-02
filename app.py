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
    GET    /api/cleanup             daily cron job: delete expired QR codes

The React website (frontend/, built into public/) is served from here too, see
``website()`` at the bottom; Vercel's CDN caches its asset files.
"""

import os
import re
import sys
import time
from datetime import UTC, datetime, timedelta

from flask import Flask, jsonify, request, send_from_directory

# Make the shared "common" package next to this file importable on Vercel and locally.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import supabase as cloud  # noqa: E402
from common.config import get_settings  # noqa: E402
from common.errors import (  # noqa: E402
    AppError,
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
SHARE_MIN, SHARE_MAX, SHARE_DEFAULT = 5, 7 * 24 * 60, 60  # minutes


# ----------------------------------------------------------------- helpers


def current_user() -> str:
    """The caller's user id, taken ONLY from their verified login token."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer ") or len(header) < 20:
        raise UnauthorizedError("Sign in to continue")
    return cloud.user_id_from_token(header.removeprefix("Bearer ").strip())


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
    cloud.create_user(email, password)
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


@app.get("/api/cleanup")
def cleanup():
    """Run daily by Vercel Cron (see vercel.json). Vercel sends the CRON_SECRET."""
    secret = get_settings().cron_secret
    if not secret or request.headers.get("Authorization") != f"Bearer {secret}":
        raise UnauthorizedError("Not allowed")
    rows = cloud.expired_rows()
    cloud.delete_files([r["storage_path"] for r in rows])
    cloud.delete_rows([r["id"] for r in rows])
    return jsonify(deleted=len(rows))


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
