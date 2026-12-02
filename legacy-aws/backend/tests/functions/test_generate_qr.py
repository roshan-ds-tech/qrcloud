import json
from urllib.parse import parse_qs, urlsplit

import pytest

from common import aws, store

from .conftest import BUCKET, USER_A, body_of, make_event, s3_keys, table_items

WIFI = {
    "type": "wifi",
    "title": "Lab Wi-Fi",
    "data": {"ssid": "CSE-Lab", "password": "TopSecret#2026", "security": "WPA"},
}


def generate(handlers, body=None, **kwargs):
    return handlers["generate_qr"](make_event("POST", "/qr", body=body, **kwargs), None)


@pytest.mark.parametrize(
    "request_body",
    [
        {"type": "text", "data": {"text": "hello cloud"}},
        {"type": "url", "data": {"url": "https://aws.amazon.com"}},
        WIFI,
        {"type": "email", "data": {"to": "a@b.com", "subject": "Hi"}},
        {"type": "phone", "data": {"number": "+919876543210"}},
        {"type": "sms", "data": {"number": "+919876543210", "message": "hi"}},
        {"type": "vcard", "data": {"first_name": "Asha", "last_name": "Rao"}},
    ],
    ids=lambda b: b["type"],
)
def test_generate_stores_image_in_s3_and_metadata(cloud, handlers, request_body, decode):
    response = generate(handlers, request_body)
    assert response["statusCode"] == 201, response["body"]
    body = body_of(response)

    key = f"qr/{USER_A}/{body['qrId']}.png"
    assert s3_keys() == [key]
    obj = aws.s3_client().get_object(Bucket=BUCKET, Key=key)
    assert obj["ContentType"] == "image/png"
    assert obj["ServerSideEncryption"] == "AES256"
    image = obj["Body"].read()
    assert decode(image)  # the stored file is a real, scannable QR code

    [item] = table_items()
    assert item["userId"] == USER_A and item["s3Key"] == key
    assert item["type"] == request_body["type"]
    assert int(item["sizeBytes"]) == len(image)
    assert int(item["expiresAt"]) > 0

    url = urlsplit(body["url"])
    assert BUCKET in url.netloc + url.path and key in url.path
    assert "X-Amz-Signature" in parse_qs(url.query)
    assert body["expiresIn"] == 900
    assert "userId" not in body and "s3Key" not in body


def test_wifi_password_is_never_stored_in_preview_or_logged(cloud, handlers, capsys):
    response = generate(handlers, WIFI)
    assert response["statusCode"] == 201
    [item] = table_items()
    assert item["payloadPreview"] == "Wi-Fi: CSE-Lab (WPA)"
    assert "TopSecret" not in json.dumps(item, default=str).replace(item["s3Key"], "")
    assert "TopSecret" not in capsys.readouterr().out
    assert "TopSecret" not in response["body"]


def test_svg_format(cloud, handlers):
    body = body_of(generate(handlers, {"type": "text", "data": {"text": "x"},
                                       "options": {"format": "svg"}}))
    assert body["contentType"] == "image/svg+xml"
    [key] = s3_keys()
    assert key.endswith(".svg")


def test_base64_encoded_body_is_accepted(cloud, handlers):
    response = generate(handlers, {"type": "text", "data": {"text": "b64"}}, base64_body=True)
    assert response["statusCode"] == 201


def test_low_contrast_returns_warning(cloud, handlers):
    body = body_of(generate(handlers, {"type": "text", "data": {"text": "x"},
                                       "options": {"fg": "#CCCCCC"}}))
    assert any("contrast" in w for w in body["warnings"])


def test_emits_cloudwatch_metric(cloud, handlers, capsys):
    generate(handlers, {"type": "url", "data": {"url": "https://x.io"}})
    emf = [json.loads(line) for line in capsys.readouterr().out.splitlines() if '"_aws"' in line]
    assert emf and emf[0]["QRGenerated"] == 1 and emf[0]["Type"] == "url"
    assert emf[0]["_aws"]["CloudWatchMetrics"][0]["Namespace"] == "QRCloud"


def test_missing_token_is_401(cloud, handlers):
    response = generate(handlers, {"type": "text", "data": {"text": "x"}}, user=None)
    assert response["statusCode"] == 401
    assert s3_keys() == []


def test_suspicious_user_id_is_rejected(cloud, handlers):
    response = generate(handlers, {"type": "text", "data": {"text": "x"}}, user="../../evil")
    assert response["statusCode"] == 401


@pytest.mark.parametrize(
    ("kwargs", "status", "code"),
    [
        ({"raw_body": "{not json"}, 400, "VALIDATION_ERROR"),
        ({"raw_body": ""}, 400, "VALIDATION_ERROR"),
        ({"body": {"type": "nope"}}, 400, "VALIDATION_ERROR"),
        ({"body": {"type": "url", "data": {"url": "javascript:alert(1)"}}},
         400, "VALIDATION_ERROR"),
        ({"raw_body": json.dumps({"type": "text", "data": {"text": "x" * 9000}})},
         413, "PAYLOAD_TOO_LARGE"),
        # 1000 x "€" = 3000 UTF-8 bytes; level H holds at most 1273 bytes.
        ({"body": {"type": "text", "data": {"text": "€" * 1000}, "options": {"ec": "H"}}},
         413, "PAYLOAD_TOO_LARGE"),
    ],
)
def test_bad_requests(cloud, handlers, kwargs, status, code):
    response = handlers["generate_qr"](make_event("POST", "/qr", **kwargs), None)
    assert response["statusCode"] == status
    assert body_of(response)["error"]["code"] == code
    assert s3_keys() == [] and table_items() == []


def test_quota_is_enforced_per_user(cloud, handlers, monkeypatch, create_qr):
    monkeypatch.setenv("MAX_ITEMS_PER_USER", "2")
    create_qr()
    create_qr()
    response = generate(handlers, {"type": "text", "data": {"text": "third"}})
    assert response["statusCode"] == 429
    assert body_of(response)["error"]["code"] == "QUOTA_EXCEEDED"
    assert len(s3_keys()) == 2


def test_failed_database_write_removes_uploaded_image(cloud, handlers, monkeypatch):
    def broken_put(item):
        raise RuntimeError("DynamoDB unavailable")

    monkeypatch.setattr(store, "put", broken_put)
    response = generate(handlers, {"type": "text", "data": {"text": "x"}})
    assert response["statusCode"] == 500
    assert body_of(response)["error"]["code"] == "INTERNAL_ERROR"
    assert "DynamoDB" not in response["body"]  # no internal details leak to the client
    assert s3_keys() == []
