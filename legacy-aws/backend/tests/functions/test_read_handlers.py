"""list_qr, get_qr, share_qr and stats - including cross-user isolation."""

import time
from urllib.parse import parse_qs, urlsplit

import pytest

from common import aws, store

from .conftest import USER_A, USER_B, body_of, make_event


def call(handlers, name, method, path, **kwargs):
    return handlers[name](make_event(method, path, **kwargs), None)


def get_qr(handlers, qr_id, user=USER_A, query=None):
    return call(handlers, "get_qr", "GET", f"/qr/{qr_id}", user=user,
                path_params={"qrId": qr_id}, query=query)


def insert_expired(user=USER_A):
    qr_id = "01AAAAAAAAAAAAAAAAAAAAAAAA"
    aws.table().put_item(Item={
        "userId": user, "qrId": qr_id, "type": "text", "title": "old",
        "s3Key": f"qr/{user}/{qr_id}.png", "sizeBytes": 10,
        "expiresAt": int(time.time()) - 60,
    })
    return qr_id


# ---------------------------------------------------------------- list_qr

def test_list_is_empty_for_new_user(cloud, handlers):
    body = body_of(call(handlers, "list_qr", "GET", "/qr"))
    assert body == {"items": [], "nextToken": None}


def test_list_newest_first_with_pagination(cloud, handlers, create_qr):
    ids = [create_qr(data={"text": f"n{i}"})["qrId"] for i in range(3)]

    page1 = body_of(call(handlers, "list_qr", "GET", "/qr", query={"limit": "2"}))
    assert [i["qrId"] for i in page1["items"]] == [ids[2], ids[1]]
    assert page1["nextToken"]
    assert all("X-Amz-Signature" in i["thumbUrl"] for i in page1["items"])

    page2 = body_of(call(handlers, "list_qr", "GET", "/qr",
                         query={"limit": "2", "nextToken": page1["nextToken"]}))
    assert [i["qrId"] for i in page2["items"]] == [ids[0]]
    assert page2["nextToken"] is None


def test_list_only_shows_callers_items(cloud, handlers, create_qr):
    create_qr(user=USER_A)
    create_qr(user=USER_B)
    create_qr(user=USER_B)
    assert len(body_of(call(handlers, "list_qr", "GET", "/qr", user=USER_A))["items"]) == 1
    assert len(body_of(call(handlers, "list_qr", "GET", "/qr", user=USER_B))["items"]) == 2


def test_list_hides_expired_items(cloud, handlers, create_qr):
    insert_expired()
    create_qr()
    assert len(body_of(call(handlers, "list_qr", "GET", "/qr"))["items"]) == 1


def test_next_token_from_another_user_is_rejected(cloud, handlers, create_qr):
    create_qr(user=USER_B)
    create_qr(user=USER_B)
    token_b = body_of(call(handlers, "list_qr", "GET", "/qr", user=USER_B,
                           query={"limit": "1"}))["nextToken"]
    response = call(handlers, "list_qr", "GET", "/qr", user=USER_A, query={"nextToken": token_b})
    assert response["statusCode"] == 400


@pytest.mark.parametrize("query", [{"limit": "0"}, {"limit": "51"}, {"limit": "abc"},
                                   {"nextToken": "garbage!!"}, {"nextToken": "e30"}])
def test_list_rejects_bad_query(cloud, handlers, query):
    assert call(handlers, "list_qr", "GET", "/qr", query=query)["statusCode"] == 400


def test_list_requires_login(cloud, handlers):
    assert call(handlers, "list_qr", "GET", "/qr", user=None)["statusCode"] == 401


# ---------------------------------------------------------------- get_qr

def test_get_returns_metadata_and_view_url(cloud, handlers, create_qr):
    created = create_qr(title="My Site", type="url", data={"url": "https://x.io"})
    response = get_qr(handlers, created["qrId"])
    assert response["statusCode"] == 200
    body = body_of(response)
    assert body["title"] == "My Site" and body["type"] == "url"
    assert "response-content-disposition" not in body["url"]


def test_get_download_url_sets_attachment_filename(cloud, handlers, create_qr):
    created = create_qr(title='My "Site"/../', type="url", data={"url": "https://x.io"})
    body = body_of(get_qr(handlers, created["qrId"], query={"download": "1"}))
    disposition = parse_qs(urlsplit(body["url"]).query)["response-content-disposition"][0]
    assert disposition == 'attachment; filename="My Site.png"'


def test_get_other_users_qr_is_404(cloud, handlers, create_qr):
    created = create_qr(user=USER_B)
    response = get_qr(handlers, created["qrId"], user=USER_A)
    assert response["statusCode"] == 404
    assert body_of(response)["error"]["code"] == "NOT_FOUND"


@pytest.mark.parametrize("bad_id", ["nope", "../../etc", "01AAAAAAAAAAAAAAAAAAAAAAAU"])
def test_get_malformed_id_is_404(cloud, handlers, bad_id):
    assert get_qr(handlers, bad_id)["statusCode"] == 404


def test_get_expired_is_404(cloud, handlers):
    assert get_qr(handlers, insert_expired())["statusCode"] == 404


# ---------------------------------------------------------------- share_qr

def share(handlers, qr_id, body=None, user=USER_A):
    return call(handlers, "share_qr", "POST", f"/qr/{qr_id}/share", user=user,
                path_params={"qrId": qr_id}, body=body)


def test_share_default_one_hour(cloud, handlers, create_qr):
    qr_id = create_qr()["qrId"]
    body = body_of(share(handlers, qr_id))
    assert body["minutes"] == 60
    assert parse_qs(urlsplit(body["shareUrl"]).query)["X-Amz-Expires"] == ["3600"]
    assert body["expiresAt"].endswith("Z")


def test_share_custom_duration(cloud, handlers, create_qr):
    qr_id = create_qr()["qrId"]
    body = body_of(share(handlers, qr_id, {"minutes": 30}))
    assert parse_qs(urlsplit(body["shareUrl"]).query)["X-Amz-Expires"] == ["1800"]


@pytest.mark.parametrize("body", [{"minutes": 1}, {"minutes": 721}, {"minutes": "x"},
                                  {"minutes": True}, ["list"]])
def test_share_rejects_bad_duration(cloud, handlers, create_qr, body):
    qr_id = create_qr()["qrId"]
    assert share(handlers, qr_id, body)["statusCode"] == 400


def test_share_other_users_qr_is_404(cloud, handlers, create_qr):
    qr_id = create_qr(user=USER_B)["qrId"]
    assert share(handlers, qr_id, user=USER_A)["statusCode"] == 404


# ---------------------------------------------------------------- stats

def test_stats_counts_by_type_and_bytes(cloud, handlers, create_qr):
    a1 = create_qr()
    a2 = create_qr(type="url", data={"url": "https://x.io"})
    create_qr(user=USER_B)
    insert_expired()

    body = body_of(call(handlers, "stats", "GET", "/stats"))
    assert body["total"] == 2
    assert body["byType"]["text"] == 1 and body["byType"]["url"] == 1
    assert body["byType"]["wifi"] == 0
    assert body["bytes"] == a1["sizeBytes"] + a2["sizeBytes"]


def test_stats_for_new_user(cloud, handlers):
    body = body_of(call(handlers, "stats", "GET", "/stats", user=USER_B))
    assert body["total"] == 0 and body["bytes"] == 0


def test_store_count_and_public_fields(cloud, create_qr):
    create_qr()
    assert store.count_for_user(USER_A) == 1
    assert store.count_for_user(USER_B) == 0
