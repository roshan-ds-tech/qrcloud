import xml.etree.ElementTree as ET

import pytest

from common.errors import PayloadTooLargeError
from common.qr_render import contrast_ratio, render, scannability_warnings
from common.validators import DEFAULT_OPTIONS, validate_request

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def opts(**overrides):
    return {**DEFAULT_OPTIONS, **overrides}


# One realistic request per QR type. Each is validated, rendered and then decoded
# again, proving the whole pipeline produces a code a phone can actually read.
ROUND_TRIP_REQUESTS = [
    {"type": "text", "data": {"text": "Cloud Computing Mini Project #24"}},
    {"type": "url", "data": {"url": "https://aws.amazon.com/lambda/?nc=sn&loc=1"}},
    {"type": "wifi", "data": {"ssid": "Lab;WiFi", "password": "p@ss:word,1", "security": "WPA"}},
    {"type": "wifi", "data": {"ssid": "Guest", "security": "nopass", "hidden": True}},
    {"type": "email", "data": {"to": "prof@college.edu", "subject": "Project", "body": "Done!"}},
    {"type": "phone", "data": {"number": "+91 98765 43210"}},
    {"type": "sms", "data": {"number": "+15551234567", "message": "Meet at 5"}},
    {
        "type": "vcard",
        "data": {
            "first_name": "Asha",
            "last_name": "Rao",
            "org": "CSE",
            "phone": "+919876543210",
            "email": "asha@example.com",
            "url": "https://example.com",
        },
    },
]


@pytest.mark.parametrize("body", ROUND_TRIP_REQUESTS, ids=lambda b: b["type"])
@pytest.mark.parametrize("ec", ["L", "M", "Q", "H"])
def test_png_round_trip_decodes_to_original_payload(body, ec, decode):
    req = validate_request({**body, "options": {"ec": ec}})
    result = render(req.payload, req.options)
    assert result.data.startswith(PNG_MAGIC)
    assert decode(result.data) == req.payload


def test_round_trip_with_custom_colours(decode):
    result = render("coloured", opts(fg="#1E3A8A", bg="#FDF6E3"))
    assert decode(result.data) == "coloured"
    assert result.warnings == []


def test_svg_output_is_valid_xml():
    result = render("svg please", opts(format="svg", fg="#112233"))
    assert result.content_type == "image/svg+xml"
    assert result.extension == "svg"
    root = ET.fromstring(result.data)
    assert root.tag.endswith("svg")
    # segno writes colours in the shortest form, so #112233 becomes #123.
    assert b'stroke="#123"' in result.data


def test_png_metadata():
    result = render("hello", opts())
    assert result.content_type == "image/png"
    assert result.extension == "png"
    assert result.version.isdigit()


@pytest.mark.parametrize("size", [128, 300, 512, 1024])
def test_pixel_size_close_to_requested(size):
    result = render("https://example.com", opts(size=size))
    # Modules must be whole pixels, so the best achievable width is within
    # half a module-width (in pixels) of the request: |modules*scale - size| <= modules/2.
    assert abs(result.pixel_size - size) <= result.modules / 2


def test_larger_size_gives_larger_image():
    small = render("same content", opts(size=128))
    large = render("same content", opts(size=1024))
    assert large.pixel_size > small.pixel_size * 4


def test_overflow_raises_payload_too_large():
    with pytest.raises(PayloadTooLargeError) as exc:
        render("x" * 3000, opts(ec="H"))
    assert exc.value.status == 413


def test_contrast_ratio_known_values():
    assert contrast_ratio("#000000", "#FFFFFF") == pytest.approx(21.0)
    assert contrast_ratio("#777777", "#777777") == pytest.approx(1.0)


def test_low_contrast_and_inverted_warnings():
    assert scannability_warnings("#000000", "#FFFFFF") == []
    low = scannability_warnings("#BBBBBB", "#FFFFFF")
    assert any("Low contrast" in w for w in low)
    inverted = scannability_warnings("#FFFFFF", "#000000")
    assert any("inverted" in w for w in inverted)
