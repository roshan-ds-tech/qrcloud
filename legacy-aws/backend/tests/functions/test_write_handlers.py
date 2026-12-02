"""delete_qr, cleanup_on_expire and the shared http helpers."""

import pytest

from common import aws
from common.errors import ValidationError
from common.http import api_handler, int_param

from .conftest import USER_A, USER_B, body_of, make_event, s3_keys, table_items


def delete(handlers, qr_id, user=USER_A):
    event = make_event("DELETE", f"/qr/{qr_id}", user=user, path_params={"qrId": qr_id})
    return handlers["delete_qr"](event, None)


# ---------------------------------------------------------------- delete_qr

def test_delete_removes_image_and_record(cloud, handlers, create_qr):
    keep = create_qr()["qrId"]
    gone = create_qr()["qrId"]

    response = delete(handlers, gone)
    assert response["statusCode"] == 204
    assert [k for k in s3_keys() if gone in k] == []
    assert [i["qrId"] for i in table_items()] == [keep]

    assert delete(handlers, gone)["statusCode"] == 404  # already deleted


def test_cannot_delete_other_users_qr(cloud, handlers, create_qr):
    qr_id = create_qr(user=USER_B)["qrId"]
    response = delete(handlers, qr_id, user=USER_A)
    assert response["statusCode"] == 404
    assert len(s3_keys()) == 1 and len(table_items()) == 1


def test_delete_requires_login(cloud, handlers, create_qr):
    qr_id = create_qr()["qrId"]
    assert delete(handlers, qr_id, user=None)["statusCode"] == 401
    assert len(s3_keys()) == 1


# ---------------------------------------------------------------- cleanup_on_expire

def stream_record(seq, s3_key=None):
    old_image = {"userId": {"S": USER_A}, "qrId": {"S": "X"}}
    if s3_key:
        old_image["s3Key"] = {"S": s3_key}
    return {
        "eventID": f"evt-{seq}",
        "eventName": "REMOVE",
        "userIdentity": {"type": "Service", "principalId": "dynamodb.amazonaws.com"},
        "dynamodb": {"SequenceNumber": str(seq), "OldImage": old_image},
    }


def test_cleanup_deletes_images_of_expired_records(cloud, handlers, create_qr):
    first, second = create_qr(), create_qr()
    keys = s3_keys()
    event = {"Records": [stream_record(1, keys[0]), stream_record(2, keys[1])]}
    assert handlers["cleanup_on_expire"](event, None) == {"batchItemFailures": []}
    assert s3_keys() == []
    assert first and second


def test_cleanup_skips_records_without_key_and_ignores_outside_prefix(cloud, handlers, create_qr):
    create_qr()
    event = {"Records": [stream_record(1), stream_record(2, "../web/index.html")]}
    assert handlers["cleanup_on_expire"](event, None) == {"batchItemFailures": []}
    assert len(s3_keys()) == 1


def test_cleanup_reports_only_failed_records(cloud, handlers, create_qr, monkeypatch):
    create_qr()
    create_qr()
    keys = s3_keys()
    real_delete = aws.delete_image

    def flaky(key):
        if key == keys[1]:
            raise RuntimeError("S3 timeout")
        real_delete(key)

    monkeypatch.setattr(aws, "delete_image", flaky)
    event = {"Records": [stream_record(1, keys[0]), stream_record(2, keys[1])]}
    result = handlers["cleanup_on_expire"](event, None)
    assert result == {"batchItemFailures": [{"itemIdentifier": "2"}]}
    assert s3_keys() == [keys[1]]


# ---------------------------------------------------------------- http helpers

@pytest.mark.parametrize(("value", "expected"), [(None, 7), ("", 7), ("5", 5), (10, 10), (6.0, 6)])
def test_int_param_accepts(value, expected):
    assert int_param(value, "n", 7, 1, 10) == expected


@pytest.mark.parametrize("value", ["0", "11", "1.5", 2.5, True, "abc", [1]])
def test_int_param_rejects(value):
    with pytest.raises(ValidationError):
        int_param(value, "n", 7, 1, 10)


def test_unexpected_exception_becomes_safe_500(capsys):
    @api_handler("boom")
    def handler(event, context):
        raise KeyError("secret internal detail")

    response = handler(make_event(), None)
    assert response["statusCode"] == 500
    assert "secret" not in response["body"]
    assert body_of(response)["error"]["code"] == "INTERNAL_ERROR"
    log = capsys.readouterr().out
    assert "unhandled_error" in log and '"status": 500' in log
