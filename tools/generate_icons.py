#!/usr/bin/env python3
"""Generate extension icon PNGs from scratch using only the standard library.

Renders a rounded blue square with a 2x2 grid of inset white tiles — a
visual nod to the speed-dial concept. Run from the repo root:

    python3 tools/generate_icons.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

ICON_SIZES = (16, 48, 128)
BG_COLOR = (0, 113, 227)        # accent blue
TILE_COLOR = (255, 255, 255)    # inset tile white
OUTPUT_DIR = Path(__file__).resolve().parent.parent / "icons"


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def encode_png(size: int, pixels: bytes) -> bytes:
    """Encode an RGBA pixel buffer as an 8-bit PNG."""
    rows = bytearray()
    stride = size * 4
    for y in range(size):
        rows.append(0)  # filter: None
        rows.extend(pixels[y * stride : (y + 1) * stride])
    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # RGBA
    idat = zlib.compress(bytes(rows), 9)
    return signature + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", idat) + _png_chunk(b"IEND", b"")


def render_icon(size: int) -> bytes:
    """Return RGBA pixel bytes for a single icon at the given size."""
    pixels = bytearray(size * size * 4)
    radius = max(2.0, size * 0.18)

    # Layout for the inset tile grid (2x2). Skip on the smallest icon —
    # at 16x16 the grid would be unreadable, so we keep a flat blue square.
    draw_grid = size >= 32
    cell = max(1, size // 5)
    gap = max(1, size // 16)
    grid_extent = 2 * cell + gap
    grid_origin = (size - grid_extent) // 2
    tile_rects = [
        (
            grid_origin + col * (cell + gap),
            grid_origin + row * (cell + gap),
            cell,
            cell,
        )
        for row in range(2)
        for col in range(2)
    ]

    def in_rect(px: int, py: int, rect: tuple[int, int, int, int]) -> bool:
        rx, ry, rw, rh = rect
        return rx <= px < rx + rw and ry <= py < ry + rh

    for y in range(size):
        for x in range(size):
            # Anti-aliased rounded corners.
            dx = min(x, size - 1 - x)
            dy = min(y, size - 1 - y)
            alpha = 255
            if dx < radius and dy < radius:
                d = math.hypot(radius - dx, radius - dy)
                if d > radius:
                    alpha = 0
                elif d > radius - 1:
                    alpha = int(round(255 * (radius - d)))

            if alpha == 0:
                continue

            color = BG_COLOR
            if draw_grid and any(in_rect(x, y, r) for r in tile_rects):
                color = TILE_COLOR

            idx = (y * size + x) * 4
            pixels[idx] = color[0]
            pixels[idx + 1] = color[1]
            pixels[idx + 2] = color[2]
            pixels[idx + 3] = alpha

    return bytes(pixels)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in ICON_SIZES:
        path = OUTPUT_DIR / f"icon-{size}.png"
        path.write_bytes(encode_png(size, render_icon(size)))
        print(f"wrote {path.relative_to(OUTPUT_DIR.parent)}")


if __name__ == "__main__":
    main()
