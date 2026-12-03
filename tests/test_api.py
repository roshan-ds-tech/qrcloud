"""API tests with Supabase replaced by an in-memory fake (no network, no account)."""

import pytest

import app as index
from common.errors import UnauthorizedError

ALICE = "11111111-1111-1111-1111-111111111111"
BOB = "22222222-2222-2222-2222-222222222222"
ADMIN = "33333333-3333-3333-3333-333333333333"
TOKENS = {"token-alice-0000000": ALICE, "token-bob-000000000": BOB, "token-admin-000000": ADMIN}


class FakeCloud:
    """Stands in for common.supabase: same function names, data kept in dicts."""

    def __init__(self):
        self.files: dict[str, bytes] = {}
        self.rows: dict[str, dict] = {}
        self.users: list[str] = []
        self.accounts: dict[str, dict] = {
            ALICE: {
                "id": ALICE,
                "email": "alice@example.com",
                "created_at": "2026-12-01T10:00:00Z",
            },
            BOB: {"id": BOB, "email": "bob@example.com", "created_at": "2026-12-02T10:00:00Z"},
            ADMIN: {
                "id": ADMIN,
                "email": "admin@example.com",
                "app_metadata": {"role": "admin"},
                "created_at": "2026-11-01T10:00:00Z",
            },
        }
        self.events: list[dict] = []
        self.fail_insert = False

    def user_from_token(self, token):
        if token not in TOKENS or TOKENS[token] not in self.accounts:
            raise UnauthorizedError("Your session has expired. Please log in again.")
        return self.accounts[TOKENS[token]]

    def create_user(self, email, password):
        self.users.append(email)
        user_id = f"44444444-4444-4444-4444-{len(self.users):012d}"
        self.accounts[user_id] = {
            "id": user_id,
            "email": email,
            "created_at": "2026-12-03T00:00:00Z",
        }
        return self.accounts[user_id]

    # --- activity log + admin
    def log_event(self, rows):
        for r in rows:
            self.events.append(
                {**r, "id": len(self.events) + 1, "created_at": "2026-12-03T09:00:00Z"}
            )

    def activity_page(self, limit, before_id=None, action=None, user_id=None):
        rows = sorted(self.events, key=lambda e: e["id"], reverse=True)
        if before_id:
            rows = [e for e in rows if e["id"] < before_id]
        if action:
            rows = [e for e in rows if e["action"].startswith(action)]
        if user_id:
            rows = [e for e in rows if user_id in (e["user_id"], e["target"])]
        return rows[:limit]

    def activity_since(self, since, limit=10000):
        return list(self.events)

    def delete_old_activity(self, before):
        pass

    def list_users(self):
        return list(self.accounts.values())

    def get_user(self, user_id):
        return self.accounts.get(user_id)

    def update_user(self, user_id, changes):
        user = self.accounts[user_id]
        if "ban_duration" in changes:
            user["banned_until"] = (
                None if changes["ban_duration"] == "none" else "2126-01-01T00:00:00Z"
            )
        if "app_metadata" in changes:
            user["app_metadata"] = changes["app_metadata"]
        return user

    def delete_user(self, user_id):
        del self.accounts[user_id]

    def all_codes(self, select, limit=20000):
        return list(self.rows.values())

    def codes_page(self, limit, before_id, type_, user_id, search):
        rows = sorted(self.rows.values(), key=lambda r: r["id"], reverse=True)
        rows = [
            r
            for r in rows
            if (not type_ or r["type"] == type_)
            and (not user_id or r["user_id"] == user_id)
            and (not before_id or r["id"] < before_id)
            and (not search or search.lower() in (r["title"] + r["payload_preview"]).lower())
        ]
        return rows[:limit]

    def get_any(self, qr_id):
        return self.rows.get(qr_id)

    def get_many(self, ids):
        return [self.rows[i] for i in ids if i in self.rows]

    def paths_for_user(self, user_id):
        return [r["storage_path"] for r in self.rows.values() if r["user_id"] == user_id]

    def delete_rows_for_user(self, user_id):
        for k in [k for k, r in self.rows.items() if r["user_id"] == user_id]:
            del self.rows[k]

    def upload(self, path, data, content_type):
        self.files[path] = data

    def signed_url(self, path, seconds, download_name=None):
        url = f"https://signed.example/{path}?exp={seconds}"
        return url + (f"&download={download_name}" if download_name else "")

    def signed_urls(self, paths, seconds):
        return {p: self.signed_url(p, seconds) for p in paths}

    def delete_files(self, paths):
        for p in paths:
            self.files.pop(p, None)

    def insert(self, row):
        if self.fail_insert:
            raise RuntimeError("db down")
        self.rows[row["id"]] = row

    def get(self, user_id, qr_id):
        row = self.rows.get(qr_id)
        return row if row and row["user_id"] == user_id else None

    def delete_row(self, user_id, qr_id):
        if self.get(user_id, qr_id):
            del self.rows[qr_id]

    def count_for_user(self, user_id):
        return sum(r["user_id"] == user_id for r in self.rows.values())

    def list_page(self, user_id, limit, before_id):
        mine = sorted(
            (r for r in self.rows.values() if r["user_id"] == user_id),
            key=lambda r: r["id"],
            reverse=True,
        )
        if before_id:
            mine = [r for r in mine if r["id"] < before_id]
        return mine[:limit]

    def stats_rows(self, user_id):
        return [r for r in self.rows.values() if r["user_id"] == user_id]

    def expired_rows(self, limit=500):
        return [r for r in self.rows.values() if r.get("expired")]

    def delete_rows(self, ids):
        for i in ids:
            self.rows.pop(i, None)


@pytest.fixture
def cloud(monkeypatch):
    fake = FakeCloud()
    monkeypatch.setattr(index, "cloud", fake)
    monkeypatch.setenv("CRON_SECRET", "cron-secret-value")
    return fake


@pytest.fixture
def client(cloud):
    return index.app.test_client()


def auth(token="token-alice-0000000"):
    return {"Authorization": f"Bearer {token}"}


def make_qr(client, token="token-alice-0000000", **extra):
    body = {"type": "text", "data": {"text": "Hello cloud"}, "title": "Greeting", **extra}
    return client.post("/api/qr", json=body, headers=auth(token))


def test_health_and_config(client, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://abc.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_never_shown")
    assert client.get("/api/health").json == {"ok": True}
    cfg = client.get("/api/config")
    assert cfg.json == {"supabaseUrl": "https://abc.supabase.co", "supabaseKey": "sb_publishable_x"}
    assert b"sb_secret" not in cfg.data


def test_generate_stores_image_and_metadata(client, cloud, decode):
    resp = make_qr(client)
    assert resp.status_code == 201
    body = resp.json
    assert body["type"] == "text" and body["title"] == "Greeting"
    assert body["url"].startswith("https://signed.example/")
    path = f"{ALICE}/{body['qrId']}.png"
    assert decode(cloud.files[path]) == "Hello cloud"  # stored image really scans
    row = cloud.rows[body["qrId"]]
    assert row["user_id"] == ALICE and row["storage_path"] == path
    assert "user_id" not in body and "storage_path" not in body


def test_wifi_password_is_masked_in_preview(client, cloud):
    resp = client.post(
        "/api/qr",
        headers=auth(),
        json={
            "type": "wifi",
            "data": {"ssid": "Home", "password": "supersecret", "security": "WPA"},
        },
    )
    assert resp.status_code == 201
    assert "supersecret" not in resp.json["payloadPreview"]


def test_svg_format(client, cloud):
    resp = make_qr(client, options={"format": "svg"})
    assert resp.status_code == 201
    assert resp.json["contentType"] == "image/svg+xml"
    assert cloud.files[f"{ALICE}/{resp.json['qrId']}.svg"].lstrip().startswith(b"<")


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer wrong-token-123456"}, {"Authorization": "Basic abc"}]
)
def test_requires_valid_login(client, headers):
    resp = client.post("/api/qr", json={"type": "text", "data": {"text": "x"}}, headers=headers)
    assert resp.status_code == 401
    assert resp.json["error"]["code"] == "UNAUTHORIZED"


def test_validation_errors(client):
    assert client.post("/api/qr", data="not json", headers=auth()).status_code == 400
    resp = client.post("/api/qr", json={"type": "nope", "data": {}}, headers=auth())
    assert resp.status_code == 400 and resp.json["error"]["code"] == "VALIDATION_ERROR"
    big = client.post(
        "/api/qr", json={"type": "text", "data": {"text": "x" * 9000}}, headers=auth()
    )
    assert big.status_code == 413


def test_quota(client, cloud, monkeypatch):
    monkeypatch.setenv("MAX_ITEMS_PER_USER", "2")
    assert make_qr(client).status_code == 201
    assert make_qr(client).status_code == 201
    resp = make_qr(client)
    assert resp.status_code == 429 and resp.json["error"]["code"] == "QUOTA_EXCEEDED"


def test_failed_db_write_removes_uploaded_image(client, cloud):
    cloud.fail_insert = True
    resp = make_qr(client)
    assert resp.status_code == 500
    assert cloud.files == {}  # compensation: no orphan image left in storage


def test_list_newest_first_with_pagination(client, cloud):
    ids = [make_qr(client, title=f"n{i}").json["qrId"] for i in range(3)]
    first = client.get("/api/qr?limit=2", headers=auth()).json
    assert [i["qrId"] for i in first["items"]] == ids[::-1][:2]
    assert all(i["thumbUrl"] for i in first["items"])
    second = client.get(f"/api/qr?limit=2&nextToken={first['nextToken']}", headers=auth()).json
    assert [i["qrId"] for i in second["items"]] == [ids[0]]
    assert second["nextToken"] is None
    assert client.get("/api/qr?limit=0", headers=auth()).status_code == 400
    assert client.get("/api/qr?nextToken=../x", headers=auth()).status_code == 400


def test_get_and_download(client):
    qr_id = make_qr(client).json["qrId"]
    assert client.get(f"/api/qr/{qr_id}", headers=auth()).json["qrId"] == qr_id
    dl = client.get(f"/api/qr/{qr_id}?download=1", headers=auth()).json
    assert dl["url"].endswith("download=Greeting.png")


def test_users_cannot_see_each_others_codes(client, cloud):
    qr_id = make_qr(client).json["qrId"]
    bob = auth("token-bob-000000000")
    assert client.get(f"/api/qr/{qr_id}", headers=bob).status_code == 404
    assert client.post(f"/api/qr/{qr_id}/share", headers=bob).status_code == 404
    assert client.delete(f"/api/qr/{qr_id}", headers=bob).status_code == 404
    assert client.get("/api/qr", headers=bob).json["items"] == []
    assert qr_id in cloud.rows  # still there


def test_share_link(client):
    qr_id = make_qr(client).json["qrId"]
    resp = client.post(f"/api/qr/{qr_id}/share", json={"minutes": 30}, headers=auth())
    assert resp.status_code == 200
    assert resp.json["minutes"] == 30 and "exp=1800" in resp.json["shareUrl"]
    assert (
        client.post(f"/api/qr/{qr_id}/share", json={"minutes": 1}, headers=auth()).status_code
        == 400
    )


def test_delete_removes_image_and_row(client, cloud):
    qr_id = make_qr(client).json["qrId"]
    assert client.delete(f"/api/qr/{qr_id}", headers=auth()).status_code == 204
    assert cloud.rows == {} and cloud.files == {}
    assert client.get(f"/api/qr/{qr_id}", headers=auth()).status_code == 404
    assert client.get("/api/qr/not-a-valid-id", headers=auth()).status_code == 404


def test_stats(client):
    make_qr(client)
    client.post(
        "/api/qr", headers=auth(), json={"type": "url", "data": {"url": "https://example.com"}}
    )
    stats = client.get("/api/stats", headers=auth()).json
    assert stats["total"] == 2 and stats["byType"]["text"] == 1 and stats["byType"]["url"] == 1
    assert stats["bytes"] > 0


def test_signup(client, cloud):
    assert (
        client.post("/api/signup", json={"email": "a@b.co", "password": "longpass1"}).status_code
        == 201
    )
    assert cloud.users == ["a@b.co"]
    bad = client.post("/api/signup", json={"email": "nope", "password": "short"})
    assert bad.status_code == 400 and len(bad.json["error"]["details"]) == 2


def test_cleanup_cron(client, cloud):
    qr_id = make_qr(client).json["qrId"]
    cloud.rows[qr_id]["expired"] = True
    assert client.get("/api/cleanup").status_code == 401
    resp = client.get("/api/cleanup", headers={"Authorization": "Bearer cron-secret-value"})
    assert resp.json == {"deleted": 1}
    assert cloud.rows == {} and cloud.files == {}


def test_unknown_route_is_json_404(client):
    resp = client.get("/api/nope")
    assert resp.status_code == 404 and resp.json["error"]["code"] == "NOT_FOUND"


def test_website_is_served_with_deep_links(client, tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root></div>")
    (tmp_path / "assets" / "app-123.js").write_text("console.log(1)")
    monkeypatch.setattr(index, "PUBLIC_DIR", str(tmp_path))
    for path in ("/", "/login", "/app", "/app/library"):
        resp = client.get(path)
        assert resp.status_code == 200 and b"id=root" in resp.data
        assert resp.headers["Cache-Control"] == "no-store"
    asset = client.get("/assets/app-123.js")
    assert asset.data == b"console.log(1)" and "immutable" in asset.headers["Cache-Control"]
    assert b"id=root" in client.get("/../app.py").data  # no escaping the folder
    assert client.get("/api/nope").json["error"]["code"] == "NOT_FOUND"


# ------------------------------------------------------------------- admin

ADMIN_AUTH = {"Authorization": "Bearer token-admin-000000"}


def test_me_says_who_is_admin(client):
    assert client.get("/api/me", headers=auth()).json["isAdmin"] is False
    assert client.get("/api/me", headers=ADMIN_AUTH).json["isAdmin"] is True


def test_admin_routes_are_admins_only(client):
    for method, path in [
        ("get", "/api/admin/overview"),
        ("get", "/api/admin/users"),
        ("get", "/api/admin/codes"),
        ("get", "/api/admin/activity"),
        ("post", "/api/admin/cleanup"),
        ("delete", f"/api/admin/users/{BOB}"),
    ]:
        assert getattr(client, method)(path, headers=auth()).status_code == 403, path
        assert getattr(client, method)(path).status_code == 401, path


def test_actions_are_logged(client, cloud):
    qr_id = make_qr(client).json["qrId"]
    client.get(f"/api/qr/{qr_id}?download=1", headers=auth())
    client.post(f"/api/qr/{qr_id}/share", json={"minutes": 30}, headers=auth())
    client.post(
        "/api/session", headers=auth(), environ_base={"HTTP_USER_AGENT": "x Chrome/1 Mac OS"}
    )
    client.delete(f"/api/qr/{qr_id}", headers=auth())
    actions = [e["action"] for e in cloud.events]
    assert actions == ["code.create", "code.download", "code.share", "account.login", "code.delete"]
    assert cloud.events[0]["email"] == "alice@example.com" and cloud.events[0]["target"] == qr_id
    assert cloud.events[3]["detail"]["device"] == "Chrome on Mac"
    feed = client.get("/api/admin/activity?action=code.", headers=ADMIN_AUTH).json["items"]
    assert [e["action"] for e in feed] == [
        "code.delete",
        "code.share",
        "code.download",
        "code.create",
    ]


def test_admin_overview_and_users(client):
    make_qr(client)
    make_qr(client, token="token-bob-000000000")
    make_qr(client, token="token-bob-000000000")
    body = client.get("/api/admin/overview?tz=-330", headers=ADMIN_AUTH).json
    assert body["totals"]["users"] == 3 and body["totals"]["codes"] == 3
    assert len(body["days"]) == 30 and len(body["heatmap"]) == 7
    assert body["topUsers"][0] == {"id": BOB, "email": "bob@example.com", "codes": 2}
    users = {
        u["email"]: u for u in client.get("/api/admin/users", headers=ADMIN_AUTH).json["items"]
    }
    assert users["bob@example.com"]["codes"] == 2 and users["admin@example.com"]["isAdmin"]


def test_admin_sees_all_codes_and_one_user(client):
    make_qr(client)
    make_qr(client, token="token-bob-000000000")
    items = client.get("/api/admin/codes", headers=ADMIN_AUTH).json["items"]
    assert {i["ownerEmail"] for i in items} == {"alice@example.com", "bob@example.com"}
    assert client.get("/api/admin/codes?type=nope", headers=ADMIN_AUTH).status_code == 400
    detail = client.get(f"/api/admin/users/{BOB}", headers=ADMIN_AUTH).json
    assert detail["user"]["codes"] == 1 and detail["codes"][0]["userId"] == BOB
    assert client.get("/api/admin/users/not-a-uuid", headers=ADMIN_AUTH).status_code == 404


def test_admin_suspend_blocks_the_user(client, cloud):
    resp = client.patch(f"/api/admin/users/{BOB}", json={"banned": True}, headers=ADMIN_AUTH)
    assert resp.status_code == 200 and resp.json["banned"] is True
    assert client.get("/api/qr", headers=auth("token-bob-000000000")).status_code == 403
    client.patch(f"/api/admin/users/{BOB}", json={"banned": False}, headers=ADMIN_AUTH)
    assert client.get("/api/qr", headers=auth("token-bob-000000000")).status_code == 200
    assert [e["action"] for e in cloud.events] == ["admin.user.suspend", "admin.user.restore"]


def test_admin_cannot_lock_themselves_out(client):
    for body in ({"banned": True}, {"admin": False}):
        assert (
            client.patch(f"/api/admin/users/{ADMIN}", json=body, headers=ADMIN_AUTH).status_code
            == 400
        )
    assert client.delete(f"/api/admin/users/{ADMIN}", headers=ADMIN_AUTH).status_code == 400


def test_admin_promote_and_password(client):
    resp = client.patch(f"/api/admin/users/{ALICE}", json={"admin": True}, headers=ADMIN_AUTH)
    assert resp.json["isAdmin"] is True
    assert client.get("/api/admin/users", headers=auth()).status_code == 200
    bad = client.patch(f"/api/admin/users/{BOB}", json={"password": "short"}, headers=ADMIN_AUTH)
    assert bad.status_code == 400


def test_admin_delete_user_removes_everything(client, cloud):
    make_qr(client, token="token-bob-000000000")
    assert client.delete(f"/api/admin/users/{BOB}", headers=ADMIN_AUTH).status_code == 204
    assert BOB not in cloud.accounts and not cloud.rows and not cloud.files


def test_admin_bulk_delete_codes(client, cloud):
    ids = [make_qr(client).json["qrId"], make_qr(client, token="token-bob-000000000").json["qrId"]]
    resp = client.post("/api/admin/codes/delete", json={"ids": ids}, headers=ADMIN_AUTH)
    assert resp.json == {"deleted": 2} and not cloud.rows and not cloud.files
    assert (
        client.post("/api/admin/codes/delete", json={"ids": ["x"]}, headers=ADMIN_AUTH).status_code
        == 400
    )


def test_admin_create_user(client):
    resp = client.post(
        "/api/admin/users",
        json={"email": "New@Example.com", "password": "longenough1"},
        headers=ADMIN_AUTH,
    )
    assert resp.status_code == 201 and resp.json["email"] == "new@example.com"
