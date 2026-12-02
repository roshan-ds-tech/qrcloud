import pytest

from common.payloads import build_payload, build_preview


@pytest.mark.parametrize(
    ("qr_type", "data", "expected"),
    [
        ("text", {"text": "Hello cloud"}, "Hello cloud"),
        ("url", {"url": "https://aws.amazon.com/s3/"}, "https://aws.amazon.com/s3/"),
        (
            "wifi",
            {"ssid": "Home", "password": "secret123", "security": "WPA", "hidden": False},
            "WIFI:T:WPA;S:Home;P:secret123;H:false;;",
        ),
        (
            "wifi",
            {"ssid": "Cafe", "security": "nopass", "hidden": True},
            "WIFI:T:nopass;S:Cafe;H:true;;",
        ),
        ("email", {"to": "a@b.com"}, "mailto:a@b.com"),
        (
            "email",
            {"to": "a@b.com", "subject": "Hi there", "body": "Line1\nLine2 & more"},
            "mailto:a@b.com?subject=Hi%20there&body=Line1%0ALine2%20%26%20more",
        ),
        ("phone", {"number": "+919876543210"}, "tel:+919876543210"),
        ("sms", {"number": "+15551234", "message": "On my way"}, "SMSTO:+15551234:On my way"),
        ("sms", {"number": "12345"}, "SMSTO:12345:"),
    ],
)
def test_build_payload(qr_type, data, expected):
    assert build_payload(qr_type, data) == expected


def test_wifi_escapes_special_characters():
    payload = build_payload(
        "wifi", {"ssid": 'My;Net,"1":\\', "password": "p;a,s:s", "security": "WPA"}
    )
    assert payload == 'WIFI:T:WPA;S:My\\;Net\\,\\"1\\"\\:\\\\;P:p\\;a\\,s\\:s;H:false;;'


def test_vcard_full():
    payload = build_payload(
        "vcard",
        {
            "first_name": "Asha",
            "last_name": "Rao",
            "org": "Dept. of CSE; RVCE",
            "job_title": "Student",
            "phone": "+919876543210",
            "email": "asha@example.com",
            "url": "https://example.com",
        },
    )
    assert payload == "\r\n".join(
        [
            "BEGIN:VCARD",
            "VERSION:3.0",
            "N:Rao;Asha;;;",
            "FN:Asha Rao",
            "ORG:Dept. of CSE\\; RVCE",
            "TITLE:Student",
            "TEL;TYPE=CELL:+919876543210",
            "EMAIL:asha@example.com",
            "URL:https://example.com",
            "END:VCARD",
        ]
    )


def test_vcard_minimal_only_last_name():
    payload = build_payload("vcard", {"last_name": "Rao"})
    assert "N:Rao;;;;" in payload
    assert "FN:Rao" in payload
    assert "ORG" not in payload


def test_unknown_type_raises():
    with pytest.raises(ValueError):
        build_payload("bitcoin", {})


def test_wifi_preview_never_contains_password():
    preview = build_preview("wifi", {"ssid": "Home", "password": "supersecret", "security": "WPA"})
    assert "supersecret" not in preview
    assert preview == "Wi-Fi: Home (WPA)"


def test_preview_is_truncated_to_one_line():
    preview = build_preview("text", {"text": "line one\nline two " + "x" * 200})
    assert "\n" not in preview
    assert len(preview) == 80
    assert preview.endswith("…")


@pytest.mark.parametrize(
    ("qr_type", "data", "expected"),
    [
        ("email", {"to": "a@b.com", "body": "private"}, "Email to a@b.com"),
        ("phone", {"number": "+1555"}, "Call +1555"),
        ("sms", {"number": "+1555", "message": "private"}, "SMS to +1555"),
        ("vcard", {"first_name": "Asha", "last_name": "Rao"}, "Contact: Asha Rao"),
        ("url", {"url": "https://x.io"}, "https://x.io"),
    ],
)
def test_previews(qr_type, data, expected):
    assert build_preview(qr_type, data) == expected
