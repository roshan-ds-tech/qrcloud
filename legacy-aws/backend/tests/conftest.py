import cv2
import numpy as np
import pytest


def decode_png(data: bytes) -> str:
    """Decode a QR code PNG the way a phone camera would, using OpenCV."""
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    assert image is not None, "PNG could not be read"
    text, points, _ = cv2.QRCodeDetector().detectAndDecode(image)
    assert points is not None, "No QR code detected in image"
    return text


@pytest.fixture
def decode():
    return decode_png


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for name in ("MAX_PAYLOAD_CHARS", "ALLOWED_ORIGIN", "LOG_LEVEL"):
        monkeypatch.delenv(name, raising=False)
