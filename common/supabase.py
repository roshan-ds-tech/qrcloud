"""Talks to the three Supabase cloud services QRCloud uses, over plain HTTPS:

  * Auth     (/auth/v1)    - who is the signed-in user?        (like AWS Cognito)
  * Storage  (/storage/v1) - private bucket for QR images      (like AWS S3)
  * Database (/rest/v1)    - Postgres table of QR metadata     (like AWS DynamoDB)

The server uses the *secret* key, which bypasses Row Level Security, so every
query below filters by ``user_id`` taken from the verified login token. The
browser never sees this key.
"""

import re
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

import requests

from common.config import get_settings
from common.errors import AppError, ForbiddenError, UnauthorizedError, ValidationError

TABLE = "qr_codes"
ACTIVITY = "activity_log"
TIMEOUT = 10  # seconds per call; Vercel functions time out a little later


class CloudError(AppError):
    """A Supabase call failed (shown to the user as a generic 502)."""

    status = 502
    code = "UPSTREAM_ERROR"


def _base() -> str:
    url = get_settings().supabase_url
    if not url:
        raise RuntimeError("SUPABASE_URL is not set")
    return url


def _server_headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    key = get_settings().supabase_secret_key
    if not key:
        raise RuntimeError("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not set")
    headers = {"apikey": key}
    # Older "service_role" keys are JWTs and must also go in Authorization.
    # Newer "sb_secret_..." keys must not: the apikey header alone is enough.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    headers.update(extra or {})
    return headers


def _check(resp: requests.Response, what: str) -> requests.Response:
    if resp.status_code >= 400:
        # Log only the status code: the body may echo user data.
        print(f"supabase_error what={what} status={resp.status_code}")  # noqa: T201
        raise CloudError(f"Cloud service error ({what})")
    return resp


# --------------------------------------------------------------------------- Auth


def user_from_token(token: str) -> dict[str, Any]:
    """Ask Supabase Auth who owns this access token. Invalid/expired -> 401."""
    settings = get_settings()
    resp = requests.get(
        f"{_base()}/auth/v1/user",
        headers={"apikey": settings.supabase_public_key, "Authorization": f"Bearer {token}"},
        timeout=TIMEOUT,
    )
    if resp.status_code == 403 and b"banned" in resp.content:
        raise ForbiddenError("This account has been suspended.")
    if resp.status_code in (401, 403):
        raise UnauthorizedError("Your session has expired. Please log in again.")
    user = _check(resp, "auth").json()
    if not user.get("id"):
        raise UnauthorizedError("Sign in to continue")
    return user


def user_id_from_token(token: str) -> str:
    return user_from_token(token)["id"]


def create_user(email: str, password: str) -> dict[str, Any]:
    """Create an already-confirmed user (no confirmation e-mail needed for the demo)."""
    resp = requests.post(
        f"{_base()}/auth/v1/admin/users",
        headers=_server_headers(),
        json={"email": email, "password": password, "email_confirm": True},
        timeout=TIMEOUT,
    )
    if resp.status_code in (400, 422):  # e.g. e-mail already registered, weak password
        body = resp.json() if resp.content else {}
        raise ValidationError(body.get("msg") or body.get("message") or "Could not sign up")
    return _check(resp, "auth.create_user").json()


# ------------------------------------------------------------------------ Storage


def _object_url(path: str) -> str:
    return f"{_base()}/storage/v1/object/{get_settings().bucket}/{quote(path)}"


def upload(path: str, data: bytes, content_type: str) -> None:
    resp = requests.post(
        _object_url(path),
        headers=_server_headers({"Content-Type": content_type, "Cache-Control": "0"}),
        data=data,
        timeout=TIMEOUT,
    )
    _check(resp, "storage.upload")


def signed_url(path: str, seconds: int, download_name: str | None = None) -> str:
    """A time-limited link to a private file (like an S3 presigned URL)."""
    bucket = get_settings().bucket
    resp = requests.post(
        f"{_base()}/storage/v1/object/sign/{bucket}/{quote(path)}",
        headers=_server_headers(),
        json={"expiresIn": seconds},
        timeout=TIMEOUT,
    )
    url = f"{_base()}/storage/v1{_check(resp, 'storage.sign').json()['signedURL']}"
    if download_name:
        url += f"&download={quote(download_name)}"
    return url


def signed_urls(paths: list[str], seconds: int) -> dict[str, str]:
    """Sign many files in one request (used by the gallery)."""
    if not paths:
        return {}
    bucket = get_settings().bucket
    resp = requests.post(
        f"{_base()}/storage/v1/object/sign/{bucket}",
        headers=_server_headers(),
        json={"expiresIn": seconds, "paths": paths},
        timeout=TIMEOUT,
    )
    return {
        entry["path"]: f"{_base()}/storage/v1{entry['signedURL']}"
        for entry in _check(resp, "storage.sign_many").json()
        if entry.get("signedURL")
    }


def delete_files(paths: list[str]) -> None:
    if not paths:
        return
    resp = requests.delete(
        f"{_base()}/storage/v1/object/{get_settings().bucket}",
        headers=_server_headers(),
        json={"prefixes": paths},
        timeout=TIMEOUT,
    )
    _check(resp, "storage.delete")


# ----------------------------------------------------------------------- Database


def _rest(method: str, query: str = "", table: str = TABLE, **kwargs: Any) -> requests.Response:
    extra = kwargs.pop("headers", {})
    resp = requests.request(
        method,
        f"{_base()}/rest/v1/{table}{query}",
        headers=_server_headers(extra),
        timeout=TIMEOUT,
        **kwargs,
    )
    return _check(resp, f"db.{table}.{method.lower()}")


def _now() -> str:
    return quote(datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"))


def insert(row: dict[str, Any]) -> None:
    _rest("POST", json=row, headers={"Prefer": "return=minimal"})


def get(user_id: str, qr_id: str) -> dict[str, Any] | None:
    rows = _rest(
        "GET", f"?id=eq.{qr_id}&user_id=eq.{user_id}&expires_at=gt.{_now()}&select=*"
    ).json()
    return rows[0] if rows else None


def delete_row(user_id: str, qr_id: str) -> None:
    _rest("DELETE", f"?id=eq.{qr_id}&user_id=eq.{user_id}")


def count_for_user(user_id: str) -> int:
    resp = _rest("HEAD", f"?user_id=eq.{user_id}&select=id", headers={"Prefer": "count=exact"})
    # Content-Range looks like "0-9/42" or "*/0"; the total is after the slash.
    return int(resp.headers.get("Content-Range", "*/0").split("/")[-1])


def list_page(user_id: str, limit: int, before_id: str | None) -> list[dict[str, Any]]:
    """Newest first. IDs are time-sortable, so "older than X" is just id < X."""
    query = f"?user_id=eq.{user_id}&expires_at=gt.{_now()}&order=id.desc&limit={limit}"
    if before_id:
        query += f"&id=lt.{before_id}"
    return _rest("GET", query + "&select=*").json()


def stats_rows(user_id: str) -> list[dict[str, Any]]:
    return _rest(
        "GET", f"?user_id=eq.{user_id}&expires_at=gt.{_now()}&select=type,size_bytes"
    ).json()


def expired_rows(limit: int = 500) -> list[dict[str, Any]]:
    return _rest("GET", f"?expires_at=lte.{_now()}&select=id,storage_path&limit={limit}").json()


def delete_rows(ids: list[str]) -> None:
    if ids:
        _rest("DELETE", f"?id=in.({','.join(ids)})")


# --------------------------------------------------------------- Activity log


def log_event(rows: list[dict[str, Any]]) -> None:
    _rest("POST", table=ACTIVITY, json=rows, headers={"Prefer": "return=minimal"})


def activity_page(
    limit: int, before_id: int | None = None, action: str | None = None, user_id: str | None = None
) -> list[dict[str, Any]]:
    """Newest first; ``action`` may be a prefix such as "code." or "admin."."""
    query = f"?order=id.desc&limit={limit}&select=*"
    if before_id:
        query += f"&id=lt.{before_id}"
    if action:
        op = "like" if action.endswith(".") else "eq"
        query += f"&action={op}.{quote(action)}{'*' if op == 'like' else ''}"
    if user_id:
        query += f"&or=(user_id.eq.{user_id},target.eq.{user_id})"
    return _rest("GET", query, table=ACTIVITY).json()


def activity_since(since: str, limit: int = 10000) -> list[dict[str, Any]]:
    query = f"?created_at=gte.{quote(since)}&select=action,created_at&order=id.desc&limit={limit}"
    return _rest("GET", query, table=ACTIVITY).json()


def delete_old_activity(before: str) -> None:
    _rest("DELETE", f"?created_at=lt.{quote(before)}", table=ACTIVITY)


# ------------------------------------------------------------- Admin: users


def list_users() -> list[dict[str, Any]]:
    """Every account (Supabase Auth admin API, 1000 per page)."""
    users, page = [], 1
    while True:
        resp = requests.get(
            f"{_base()}/auth/v1/admin/users?page={page}&per_page=1000",
            headers=_server_headers(),
            timeout=TIMEOUT,
        )
        batch = _check(resp, "auth.list_users").json().get("users", [])
        users += batch
        if len(batch) < 1000:
            return users
        page += 1


def get_user(user_id: str) -> dict[str, Any] | None:
    resp = requests.get(
        f"{_base()}/auth/v1/admin/users/{user_id}", headers=_server_headers(), timeout=TIMEOUT
    )
    if resp.status_code == 404:
        return None
    return _check(resp, "auth.get_user").json()


def update_user(user_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Ban (``ban_duration``), set a password, or change ``app_metadata`` (the admin role)."""
    resp = requests.put(
        f"{_base()}/auth/v1/admin/users/{user_id}",
        headers=_server_headers(),
        json=changes,
        timeout=TIMEOUT,
    )
    if resp.status_code in (400, 422):
        body = resp.json() if resp.content else {}
        raise ValidationError(body.get("msg") or body.get("message") or "Could not update user")
    return _check(resp, "auth.update_user").json()


def delete_user(user_id: str) -> None:
    resp = requests.delete(
        f"{_base()}/auth/v1/admin/users/{user_id}", headers=_server_headers(), timeout=TIMEOUT
    )
    _check(resp, "auth.delete_user")


# ------------------------------------------------------------- Admin: codes


def all_codes(select: str, limit: int = 20000) -> list[dict[str, Any]]:
    """Every live code (small columns only), for the admin overview."""
    return _rest("GET", f"?expires_at=gt.{_now()}&select={select}&limit={limit}").json()


def codes_page(
    limit: int, before_id: str | None, type_: str | None, user_id: str | None, search: str | None
) -> list[dict[str, Any]]:
    query = f"?expires_at=gt.{_now()}&order=id.desc&limit={limit}&select=*"
    if before_id:
        query += f"&id=lt.{before_id}"
    if type_:
        query += f"&type=eq.{quote(type_)}"
    if user_id:
        query += f"&user_id=eq.{user_id}"
    if search:
        # PostgREST "or" filter; strip characters that have meaning inside it.
        term = quote(re.sub(r"[,()*:%\\]", " ", search).strip())
        if term:
            query += f"&or=(title.ilike.*{term}*,payload_preview.ilike.*{term}*)"
    return _rest("GET", query).json()


def get_any(qr_id: str) -> dict[str, Any] | None:
    rows = _rest("GET", f"?id=eq.{qr_id}&select=*").json()
    return rows[0] if rows else None


def get_many(ids: list[str]) -> list[dict[str, Any]]:
    return _rest("GET", f"?id=in.({','.join(ids)})&select=*").json()


def paths_for_user(user_id: str) -> list[str]:
    rows = _rest("GET", f"?user_id=eq.{user_id}&select=storage_path").json()
    return [r["storage_path"] for r in rows]


def delete_rows_for_user(user_id: str) -> None:
    _rest("DELETE", f"?user_id=eq.{user_id}")
