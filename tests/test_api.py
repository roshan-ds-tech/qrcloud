"""API tests with Supabase replaced by an in-memory fake (no network, no account)."""

import pytest

import app as index
from common.errors import UnauthorizedError

ALICE = "11111111-1111-1111-1111-111111111111"
BOB = "22222222-2222-2222-2222-222222222222"
TOKENS = {"token-alice-0000000": ALICE, "token-bob-000000000": BOB}


class FakeCloud:
    """Stands in for common.supabase: same function names, data kept in dicts."""

    def __init__(self):
        self.files: dict[str, bytes] = {}
        self.rows: dict[str, dict] = {}
        self.users: list[str] = []
        self.fail_insert = False

    def user_id_from_token(self, token):
        if token not in TOKENS:
            raise UnauthorizedError("Your session has expired. Please log in again.")
        return TOKENS[token]

    def create_user(self, email, password):
        self.users.append(email)
        return {"id": "new"}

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
