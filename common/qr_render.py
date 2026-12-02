"""Render a payload string into a PNG or SVG QR code image using ``segno``."""

import io
from dataclasses import dataclass, field
from typing import Any

import segno
from segno import DataOverflowError

from common.errors import PayloadTooLargeError

MIN_CONTRAST = 3.0
CONTENT_TYPES = {"png": "image/png", "svg": "image/svg+xml"}


@dataclass
class RenderResult:
    data: bytes
    content_type: str
    extension: str
    pixel_size: int
    modules: int  # modules per side, including the quiet-zone border
    version: str
    warnings: list[str] = field(default_factory=list)


def _luminance(hex_color: str) -> float:
    """Relative luminance as defined by WCAG 2.x."""
    channels = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]

    def linear(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (linear(c) for c in channels)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(fg: str, bg: str) -> float:
    hi, lo = sorted((_luminance(fg), _luminance(bg)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def scannability_warnings(fg: str, bg: str) -> list[str]:
    warnings = []
    ratio = contrast_ratio(fg, bg)
    if ratio < MIN_CONTRAST:
        warnings.append(
            f"Low contrast between colours ({ratio:.1f}:1). Many scanners need at least "
            f"{MIN_CONTRAST:.0f}:1."
        )
    if _luminance(fg) > _luminance(bg):
        warnings.append(
            "The foreground is lighter than the background (inverted QR). "
            "Some scanner apps cannot read inverted codes."
        )
    return warnings


def render(payload: str, options: dict[str, Any]) -> RenderResult:
    """Render ``payload`` with validated ``options``.

    The module scale is chosen so the image width is as close as possible to the
    requested ``size`` in pixels (QR codes must use whole pixels per module).
    """
    try:
        qr = segno.make(payload, error=options["ec"].lower(), micro=False)
    except DataOverflowError:
        raise PayloadTooLargeError(
            "Content is too long to fit in a QR code at this error-correction level. "
            "Shorten it or choose a lower level (L or M).",
            [{"field": "data", "message": "too long for a QR code"}],
        ) from None

    border = options["border"]
    modules, _ = qr.symbol_size(scale=1, border=border)
    scale = max(1, round(options["size"] / modules))

    fmt = options["format"]
    buf = io.BytesIO()
    save_kwargs: dict[str, Any] = {
        "kind": fmt,
        "scale": scale,
        "border": border,
        "dark": options["fg"],
        "light": options["bg"],
    }
    if fmt == "svg":
        save_kwargs["title"] = "QR code"
    qr.save(buf, **save_kwargs)

    return RenderResult(
        data=buf.getvalue(),
        content_type=CONTENT_TYPES[fmt],
        extension=fmt,
        pixel_size=modules * scale,
        modules=modules,
        version=str(qr.version),
        warnings=scannability_warnings(options["fg"], options["bg"]),
    )
