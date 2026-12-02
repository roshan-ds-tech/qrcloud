import pytest

from common.errors import ValidationError
from common.validators import DEFAULT_OPTIONS, clean_text, validate_request


def fields_of(exc: pytest.ExceptionInfo) -> set[str]:
    return {d["field"] for d in exc.value.details}


def test_minimal_text_request_gets_default_options():
    req = validate_request({"type": "text", "data": {"text": "hi"}})
    assert req.type == "text"
    assert req.payload == "hi"
    assert req.options == DEFAULT_OPTIONS
    assert req.title == ""


def test_options_are_normalised():
    req = validate_request(
        {
            "type": "url",
            "title": "  Site  ",
            "data": {"url": "https://example.com"},
            "options": {"ec": "h", "format": "SVG", "fg": "#abcdef", "size": 256},
        }
    )
    assert req.options["ec"] == "H"
    assert req.options["format"] == "svg"
    assert req.options["fg"] == "#ABCDEF"
    assert req.options["size"] == 256
    assert req.title == "Site"


def test_wifi_defaults_and_nopass_drops_password():
    req = validate_request(
        {"type": "wifi", "data": {"ssid": "Cafe", "password": "ignored", "security": "nopass"}}
    )
    assert "password" not in req.data
    assert req.data["hidden"] is False

    req = validate_request({"type": "wifi", "data": {"ssid": "Home", "password": "12345678"}})
    assert req.data["security"] == "WPA"


def test_phone_number_formatting_is_stripped():
    req = validate_request({"type": "phone", "data": {"number": "+91 98765-43210"}})
    assert req.payload == "tel:+919876543210"


def test_control_characters_are_removed():
    req = validate_request({"type": "url", "data": {"url": "https://ex\x00ample.com​"}})
    assert req.payload == "https://example.com"


def test_multiline_keeps_newlines_single_line_does_not():
    assert clean_text("a\r\nb\tc\x07", multiline=True) == "a\nb\tc"
    assert clean_text("a\nb", multiline=False) == "ab"


@pytest.mark.parametrize(
    ("body", "bad_field"),
    [
        ({"type": "bitcoin", "data": {}}, "type"),
        ({"data": {"text": "x"}}, "type"),
        ({"type": "text", "data": {}}, "data.text"),
        ({"type": "text", "data": {"text": "   "}}, "data.text"),
        ({"type": "text", "data": "hello"}, "data"),
        ({"type": "text", "data": {"text": 42}}, "data.text"),
        ({"type": "text", "data": {"text": "x" * 1001}}, "data.text"),
        ({"type": "text", "data": {"text": "x", "extra": 1}}, "data.extra"),
        ({"type": "text", "data": {"text": "x"}, "admin": True}, "admin"),
        ({"type": "text", "title": "t" * 61, "data": {"text": "x"}}, "title"),
        ({"type": "text", "title": 5, "data": {"text": "x"}}, "title"),
        ({"type": "url", "data": {"url": "javascript:alert(1)"}}, "data.url"),
        ({"type": "url", "data": {"url": "ftp://files.example.com"}}, "data.url"),
        ({"type": "url", "data": {"url": "https://"}}, "data.url"),
        ({"type": "wifi", "data": {"password": "12345678"}}, "data.ssid"),
        ({"type": "wifi", "data": {"ssid": "a", "password": "short"}}, "data.password"),
        ({"type": "wifi", "data": {"ssid": "a", "security": "WEP"}}, "data.password"),
        ({"type": "wifi", "data": {"ssid": "a", "security": "WPA3"}}, "data.security"),
        (
            {"type": "wifi", "data": {"ssid": "a", "security": "nopass", "hidden": "yes"}},
            "data.hidden",
        ),
        ({"type": "email", "data": {"to": "not-an-email"}}, "data.to"),
        ({"type": "phone", "data": {"number": "call me"}}, "data.number"),
        ({"type": "sms", "data": {"number": "12"}}, "data.number"),
        ({"type": "vcard", "data": {"org": "Only org"}}, "data.first_name"),
        ({"type": "vcard", "data": {"first_name": "A", "email": "bad"}}, "data.email"),
        ({"type": "text", "data": {"text": "x"}, "options": {"size": 64}}, "options.size"),
        ({"type": "text", "data": {"text": "x"}, "options": {"size": 2048}}, "options.size"),
        ({"type": "text", "data": {"text": "x"}, "options": {"size": "512"}}, "options.size"),
        ({"type": "text", "data": {"text": "x"}, "options": {"size": True}}, "options.size"),
        ({"type": "text", "data": {"text": "x"}, "options": {"border": 11}}, "options.border"),
        ({"type": "text", "data": {"text": "x"}, "options": {"ec": "X"}}, "options.ec"),
        ({"type": "text", "data": {"text": "x"}, "options": {"format": "gif"}}, "options.format"),
        ({"type": "text", "data": {"text": "x"}, "options": {"fg": "red"}}, "options.fg"),
        ({"type": "text", "data": {"text": "x"}, "options": {"bg": "#FFF"}}, "options.bg"),
        ({"type": "text", "data": {"text": "x"}, "options": {"logo": "y"}}, "options.logo"),
        ({"type": "text", "data": {"text": "x"}, "options": []}, "options"),
    ],
)
def test_rejects_invalid_input(body, bad_field):
    with pytest.raises(ValidationError) as exc:
        validate_request(body)
    assert bad_field in fields_of(exc)
    assert exc.value.status == 400


def test_reports_all_errors_at_once():
    with pytest.raises(ValidationError) as exc:
        validate_request(
            {"type": "email", "data": {"to": "bad"}, "options": {"ec": "Z", "size": 1}}
        )
    assert {"data.to", "options.ec", "options.size"} <= fields_of(exc)


def test_body_must_be_object():
    with pytest.raises(ValidationError):
        validate_request(["not", "a", "dict"])


def test_payload_length_cap_is_configurable(monkeypatch):
    monkeypatch.setenv("MAX_PAYLOAD_CHARS", "10")
    with pytest.raises(ValidationError) as exc:
        validate_request({"type": "text", "data": {"text": "this is too long"}})
    assert "data" in fields_of(exc)
