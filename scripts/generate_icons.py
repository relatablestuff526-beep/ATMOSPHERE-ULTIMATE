#!/usr/bin/env python3
"""Generate crisp dark-first meteorological Doppler radar iOS App Icons (pure stdlib PNG writer)."""

import math
import pathlib
import struct
import sys
import zlib


def write_png(path: pathlib.Path, width: int, height: int, rgb_bytes: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw_rows = bytearray()
    stride = width * 3
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        raw_rows.extend(rgb_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), 9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.write_bytes(png)


def render_icon(size: int) -> bytearray:
    buf = bytearray(size * size * 3)
    cx = (size - 1) * 0.5
    cy = (size - 1) * 0.5
    max_r = size * 0.44

    for y in range(size):
        dy = y - cy
        for x in range(size):
            dx = x - cx
            r = math.hypot(dx, dy)
            norm_y = y / max(1, size - 1)

            # Deep atmospheric slate background
            br = int(7 + 8 * (1.0 - norm_y))
            bg = int(14 + 14 * (1.0 - norm_y))
            bb = int(26 + 22 * (1.0 - norm_y))

            if r <= max_r:
                # Radar sweep sector (top-right Doppler beam glow)
                ang = (math.degrees(math.atan2(dy, dx)) + 360.0) % 360.0
                sweep_diff = (325.0 - ang + 360.0) % 360.0
                if sweep_diff < 85.0:
                    glow = ((85.0 - sweep_diff) / 85.0) ** 1.7 * (1.0 - (r / max_r) * 0.35)
                    br = min(255, int(br + 14 * glow))
                    bg = min(255, int(bg + 165 * glow))
                    bb = min(255, int(bb + 225 * glow))

                # Concentric radar range rings (33%, 66%, 98%)
                ring_w = max(1.3, size * 0.011)
                for frac in (0.34, 0.67, 0.98):
                    dist_ring = abs(r - max_r * frac)
                    if dist_ring < ring_w:
                        t = 1.0 - dist_ring / ring_w
                        br = min(255, int(br * (1 - 0.6 * t) + 56 * 0.6 * t))
                        bg = min(255, int(bg * (1 - 0.6 * t) + 189 * 0.6 * t))
                        bb = min(255, int(bb * (1 - 0.6 * t) + 248 * 0.6 * t))

                # Crosshairs
                ch_w = max(1.0, size * 0.008)
                if abs(dx) < ch_w or abs(dy) < ch_w:
                    br = min(255, br + 18)
                    bg = min(255, bg + 48)
                    bb = min(255, bb + 70)

                # Simulated hook-echo reflectivity core accent inside sweep
                hx = cx + max_r * 0.36
                hy = cy - max_r * 0.28
                hr = math.hypot(x - hx, y - hy)
                if hr < max_r * 0.16:
                    ht = 1.0 - hr / (max_r * 0.16)
                    if ht > 0.55:
                        br, bg, bb = 244, 63, 94
                    elif ht > 0.25:
                        br, bg, bb = 249, 115, 22
                    else:
                        br, bg, bb = 34, 197, 94

                # Center station dot
                if r < max(2.2, size * 0.032):
                    br, bg, bb = 248, 250, 252

            off = (y * size + x) * 3
            buf[off] = br
            buf[off + 1] = bg
            buf[off + 2] = bb

    return buf


def main() -> None:
    out_dir = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("build/icons")
    out_dir.mkdir(parents=True, exist_ok=True)

    specs = [
        ("AppIcon60x60@2x.png", 120),
        ("AppIcon60x60@3x.png", 180),
        ("AppIcon76x76@2x.png", 152),
        ("AppIcon83.5x83.5@2x.png", 167),
        ("AppIcon512.png", 512),
    ]
    for filename, px in specs:
        rgb = render_icon(px)
        write_png(out_dir / filename, px, px, rgb)
        print(f"Generated {filename} ({px}x{px})")


if __name__ == "__main__":
    main()
