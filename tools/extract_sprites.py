"""
Cloudbox Isle — Clean 2x2 Isometric Sprite Sheet Extractor
Splits each 2x2 white-background AI sprite sheet into 4 crisp transparent PNGs
with border flood-fill alpha matting, anti-aliased edge de-fringing, and tight centering.
"""
from __future__ import annotations

import os
from collections import deque
from pathlib import Path
from PIL import Image

ARTIFACT_DIR = Path(r"C:\Users\berrk\.gemini\antigravity\brain\d99746a1-73c8-4ca6-a37d-6856cefe58dd")
OUT_DIR = Path(r"C:\Users\berrk\.gemini\antigravity\scratch\cloudbox_isle\public\sprites")


def remove_white_bg_floodfill(img: Image.Image, white_thresh: int = 238, soft_band: int = 24) -> Image.Image:
    """
    Removes outer pure-white background using flood-fill from image borders
    so interior white details (like chef hats, cream walls, clouds) stay 100% opaque!
    Also applies smooth alpha feathering + white color decontamination on boundary pixels.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg_candidate(r: int, g: int, b: int) -> bool:
        # Near-white and low saturation
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mn >= white_thresh and (mx - mn) <= 18

    visited = bytearray(w * h)
    is_bg = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    # Seed from all 4 border edges
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg_candidate(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    is_bg[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_bg_candidate(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    is_bg[idx] = 1
                    q.append((x, y))

    # 4-connected BFS flood fill
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_bg_candidate(r, g, b):
                        visited[idx] = 1
                        is_bg[idx] = 1
                        q.append((nx, ny))

    # Clear background pixels
    for y in range(h):
        row_off = y * w
        for x in range(w):
            if is_bg[row_off + x]:
                px[x, y] = (0, 0, 0, 0)

    # Anti-alias & de-fringe 2px boundary adjacent to background
    # Pixels touching transparent bg that are bright whitish get partial alpha & de-whitened RGB
    for _pass in range(2):
        boundary = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                # Check 8-neighbors for transparent bg
                touches_bg = False
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        if px[x + dx, y + dy][3] == 0:
                            touches_bg = True
                            break
                    if touches_bg:
                        break
                if touches_bg:
                    mn = min(r, g, b)
                    mx = max(r, g, b)
                    lum = (r + g + b) / 3.0
                    sat = mx - mn
                    if lum >= white_thresh - soft_band and sat <= 35:
                        # Smoothly fade out near-white fringe
                        t = max(0.0, min(1.0, (white_thresh - lum) / float(soft_band)))
                        new_a = int(a * t)
                        if new_a < 18:
                            boundary.append((x, y, (0, 0, 0, 0)))
                        else:
                            # Remove white halo contribution: C_fg = (C - (1-alpha)*255) / alpha
                            af = max(0.25, new_a / 255.0)
                            nr = max(0, min(255, int((r - (1.0 - af) * 255.0) / af)))
                            ng = max(0, min(255, int((g - (1.0 - af) * 255.0) / af)))
                            nb = max(0, min(255, int((b - (1.0 - af) * 255.0) / af)))
                            boundary.append((x, y, (nr, ng, nb, new_a)))
        for x, y, val in boundary:
            px[x, y] = val

    return rgba


def crop_and_normalize(rgba: Image.Image, target_size: int = 384, pad_ratio: float = 0.06) -> Image.Image:
    """Crops tightly to non-transparent content and fits cleanly into a square PNG anchored slightly toward bottom."""
    bbox = rgba.getbbox()
    if not bbox:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    usable = int(target_size * (1.0 - 2 * pad_ratio))
    scale = min(usable / cw, usable / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    # Anchor sprites close to the bottom so isometric ground contact is super consistent!
    bottom_pad = int(target_size * pad_ratio)
    oy = target_size - bottom_pad - nh
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def extract_sheet(sheet_path: Path, names: tuple[str, str, str, str]) -> None:
    if not sheet_path.exists():
        print(f"[SKIP] Missing sheet: {sheet_path}")
        return
    im = Image.open(sheet_path)
    w, h = im.size
    hw, hh = w // 2, h // 2
    quads = [
        (0, 0, hw, hh),      # Top-Left
        (hw, 0, w, hh),      # Top-Right
        (0, hh, hw, h),      # Bottom-Left
        (hw, hh, w, h),      # Bottom-Right
    ]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, box in zip(names, quads):
        quad = im.crop(box)
        clean = remove_white_bg_floodfill(quad)
        norm = crop_and_normalize(clean, target_size=384)
        out_path = OUT_DIR / f"{name}.png"
        norm.save(out_path, "PNG", optimize=True)
        print(f"[OK] {out_path.name} ({out_path.stat().st_size // 1024} KB)")


def find_latest(prefix: str) -> Path | None:
    matches = sorted(ARTIFACT_DIR.glob(f"{prefix}*.*"), key=lambda p: p.stat().st_mtime, reverse=True)
    return matches[0] if matches else None


def main() -> None:
    specs: list[tuple[str, tuple[str, str, str, str]]] = [
        ("lookdev_sprite_sheet", ("bakery_2", "grain_2", "nature_3", "hot_air_balloon")),
        ("sheet_bakery_grain", ("bakery_1", "bakery_3", "bakery_4", "grain_1")),
        ("sheet_grain_nature", ("grain_3", "grain_4", "nature_1", "nature_2")),
        ("sheet_nature_harbor", ("nature_4", "harbor_1", "harbor_2", "harbor_3")),
        ("sheet_harbor_extras", ("harbor_4", "cloud_crate", "villager_baker", "villager_gardener")),
    ]
    for prefix, names in specs:
        sheet = find_latest(prefix)
        if sheet:
            print(f"=== Processing {sheet.name} ===")
            extract_sheet(sheet, names)
        else:
            print(f"[WAIT] No file yet for prefix: {prefix}")


if __name__ == "__main__":
    main()
