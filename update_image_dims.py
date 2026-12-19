#!/usr/bin/env python3
"""
Incremental, zero-dependency image dimension indexer for jon.observer.

Maintains three Jekyll data tables:
  - _data/photo_dims.json   (assets/photos/<set>/<name>.{jpg,jpeg,png,webp})
  - _data/project_dims.json (assets/projects/<name>.{jpeg,jpg,png,webp})
  - _data/thought_dims.json (local & remote images referenced in thought/*.md)

Pure Python standard library (no Pillow / requests required). Supports:
  - JPEG (with EXIF Orientation 5/6/7/8 swap)
  - PNG
  - WebP (VP8 / VP8L / VP8X)
  - GIF

Usage:
  python3 update_image_dims.py           # incremental (skips already-indexed remote URLs)
  python3 update_image_dims.py --force   # re-fetch all remote URLs as well
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import glob
import json
import os
import re
import struct
import sys
import urllib.error
import urllib.request
from typing import Dict, List, Optional, Tuple

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "_data")

IMAGE_EXT_PRIORITY = (".webp", ".jpg", ".jpeg", ".png", ".gif")
USER_AGENT = "jon-observer-dims-indexer/1.0 (+https://jon.observer)"


def parse_exif_orientation(exif_bytes: bytes) -> int:
    """Return EXIF Orientation tag (1..8) from an APP1 Exif payload, or 1."""
    if not exif_bytes.startswith(b"Exif\x00\x00") or len(exif_bytes) < 14:
        return 1
    tiff = exif_bytes[6:]
    endian = tiff[:2]
    if endian == b"II":
        bo = "<"
    elif endian == b"MM":
        bo = ">"
    else:
        return 1
    if struct.unpack_from(bo + "H", tiff, 2)[0] != 42:
        return 1
    ifd0_offset = struct.unpack_from(bo + "I", tiff, 4)[0]
    if ifd0_offset + 2 > len(tiff):
        return 1
    num_entries = struct.unpack_from(bo + "H", tiff, ifd0_offset)[0]
    pos = ifd0_offset + 2
    for _ in range(num_entries):
        if pos + 12 > len(tiff):
            break
        tag, typ, count = struct.unpack_from(bo + "HHI", tiff, pos)
        if tag == 0x0112 and typ == 3 and count >= 1:
            return struct.unpack_from(bo + "H", tiff, pos + 8)[0]
        pos += 12
    return 1


def parse_image_dims(data: bytes) -> Optional[Tuple[int, int]]:
    """Parse (width, height) from image header bytes. Returns None if incomplete/unknown."""
    n = len(data)
    if n < 10:
        return None

    # PNG
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        if n < 24:
            return None
        w, h = struct.unpack_from(">II", data, 16)
        return (w, h) if w > 0 and h > 0 else None

    # GIF
    if data[:6] in (b"GIF87a", b"GIF89a"):
        w, h = struct.unpack_from("<HH", data, 6)
        return (w, h) if w > 0 and h > 0 else None

    # WebP (RIFF....WEBP)
    if n >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8 ":
            if data[23:26] == b"\x9d\x01\x2a":
                w = struct.unpack_from("<H", data, 26)[0] & 0x3FFF
                h = struct.unpack_from("<H", data, 28)[0] & 0x3FFF
                return (w, h) if w > 0 and h > 0 else None
        elif chunk == b"VP8L":
            if data[20] == 0x2F:
                bits = struct.unpack_from("<I", data, 21)[0]
                w = (bits & 0x3FFF) + 1
                h = ((bits >> 14) & 0x3FFF) + 1
                return (w, h) if w > 0 and h > 0 else None
        elif chunk == b"VP8X":
            w = 1 + int.from_bytes(data[24:27], "little")
            h = 1 + int.from_bytes(data[27:30], "little")
            return (w, h) if w > 0 and h > 0 else None
        return None

    # JPEG
    if data[:2] == b"\xff\xd8":
        i = 2
        orientation = 1
        while i < n:
            if data[i] != 0xFF:
                i += 1
                continue
            while i < n and data[i] == 0xFF:
                i += 1
            if i >= n:
                return None
            marker = data[i]
            i += 1
            # Standalone markers without length
            if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                continue
            if marker == 0xDA:  # Start of Scan — past header
                break
            if i + 2 > n:
                return None
            seg_len = struct.unpack_from(">H", data, i)[0]
            if seg_len < 2:
                return None
            seg_start = i + 2
            seg_end = i + seg_len
            if seg_end > n:
                # Truncated segment; need more bytes
                return None
            if marker == 0xE1:  # APP1 EXIF
                orientation = parse_exif_orientation(data[seg_start:seg_end])
            elif marker in (
                0xC0, 0xC1, 0xC2, 0xC3,
                0xC5, 0xC6, 0xC7,
                0xC9, 0xCA, 0xCB,
                0xCD, 0xCE, 0xCF,
            ):
                if seg_start + 5 <= n:
                    h, w = struct.unpack_from(">HH", data, seg_start + 1)
                    if orientation in (5, 6, 7, 8):
                        w, h = h, w
                    return (w, h) if w > 0 and h > 0 else None
            i = seg_end
        return None

    return None


def read_local_dims(path: str) -> Optional[Tuple[int, int]]:
    try:
        with open(path, "rb") as fh:
            head = fh.read(65536)
            dims = parse_image_dims(head)
            if dims:
                return dims
            rest = fh.read()
            if rest:
                return parse_image_dims(head + rest)
    except OSError:
        return None
    return None


def fetch_remote_dims(url: str, timeout: float = 12.0) -> Optional[Tuple[int, int]]:
    ext = url.rsplit(".", 1)[-1].lower().split("?")[0] if "." in url else ""
    first_range = "bytes=0-127" if ext in ("webp", "png", "gif") else "bytes=0-65535"

    for byte_range in (first_range, None):
        headers = {"User-Agent": USER_AGENT}
        if byte_range:
            headers["Range"] = byte_range
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                # Read up to 2 MB cap on full fallback
                data = resp.read(2 * 1024 * 1024)
            dims = parse_image_dims(data)
            if dims:
                return dims
        except urllib.error.HTTPError as err:
            if err.code == 416 and byte_range is not None:
                continue
            return None
        except Exception:
            return None
    return None


def load_json(path: str) -> Dict[str, List[int]]:
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)
        if isinstance(raw, dict):
            return raw
    except Exception:
        pass
    return {}


def save_json_if_changed(path: str, data: Dict[str, List[int]]) -> bool:
    serialized = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            if fh.read() == serialized:
                return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(serialized)
    return True


def pick_preferred_files(paths: List[str]) -> Dict[str, str]:
    """Group files by key and pick highest-priority extension."""
    grouped: Dict[str, Dict[str, str]] = {}
    for p in paths:
        ext = os.path.splitext(p)[1].lower()
        if ext not in IMAGE_EXT_PRIORITY:
            continue
        stem = os.path.splitext(p)[0]
        grouped.setdefault(stem, {})[ext] = p

    selected: Dict[str, str] = {}
    for stem, ext_map in sorted(grouped.items()):
        for ext in IMAGE_EXT_PRIORITY:
            if ext in ext_map:
                selected[stem] = ext_map[ext]
                break
    return selected


def update_photo_dims() -> Tuple[bool, int]:
    photos_root = os.path.join(ROOT, "assets", "photos")
    all_files = glob.glob(os.path.join(photos_root, "*", "*"))
    picked = pick_preferred_files(all_files)
    dims_map: Dict[str, List[int]] = {}
    for stem, fp in picked.items():
        key = os.path.relpath(stem, photos_root).replace(os.sep, "/")
        dims = read_local_dims(fp)
        if dims:
            dims_map[key] = [dims[0], dims[1]]
    out_path = os.path.join(DATA_DIR, "photo_dims.json")
    changed = save_json_if_changed(out_path, dims_map)
    return changed, len(dims_map)


def update_project_dims() -> Tuple[bool, int]:
    proj_root = os.path.join(ROOT, "assets", "projects")
    all_files = glob.glob(os.path.join(proj_root, "*"))
    picked = pick_preferred_files(all_files)
    dims_map: Dict[str, List[int]] = {}
    for stem, fp in picked.items():
        key = os.path.basename(stem)
        dims = read_local_dims(fp)
        if dims:
            dims_map[key] = [dims[0], dims[1]]
    out_path = os.path.join(DATA_DIR, "project_dims.json")
    changed = save_json_if_changed(out_path, dims_map)
    return changed, len(dims_map)


def collect_thought_image_urls() -> List[str]:
    urls = set()
    for fp in sorted(glob.glob(os.path.join(ROOT, "thought", "*.md"))):
        with open(fp, encoding="utf-8", errors="ignore") as fh:
            text = fh.read()
        for m in re.finditer(r"!\[[^\]]*\]\(([^)\s]+)", text):
            urls.add(m.group(1).strip())
        for m in re.finditer(r"""<img\b[^>]*\bsrc=["']([^"']+)["']""", text, re.I):
            urls.add(m.group(1).strip())
    return sorted(u for u in urls if u)


def update_thought_dims(force: bool = False) -> Tuple[bool, int, int, int]:
    out_path = os.path.join(DATA_DIR, "thought_dims.json")
    existing = load_json(out_path)
    urls = collect_thought_image_urls()

    dims_map: Dict[str, List[int]] = {}
    remote_todo: List[str] = []
    failed = 0

    for url in urls:
        if url.startswith(("http://", "https://")):
            if not force and url in existing and isinstance(existing[url], list) and len(existing[url]) == 2:
                dims_map[url] = existing[url]
            else:
                remote_todo.append(url)
        else:
            local_path = os.path.join(ROOT, url.lstrip("/"))
            dims = read_local_dims(local_path)
            if dims:
                dims_map[url] = [dims[0], dims[1]]
            elif url in existing:
                dims_map[url] = existing[url]
            else:
                failed += 1

    fetched = 0
    if remote_todo:
        with ThreadPoolExecutor(max_workers=12) as pool:
            futures = {pool.submit(fetch_remote_dims, u): u for u in remote_todo}
            for fut in as_completed(futures):
                u = futures[fut]
                dims = fut.result()
                if dims:
                    dims_map[u] = [dims[0], dims[1]]
                    fetched += 1
                else:
                    if u in existing:
                        dims_map[u] = existing[u]
                    failed += 1
                    print(f"WARN: failed to read dimensions for {u}", file=sys.stderr)

    changed = save_json_if_changed(out_path, dims_map)
    return changed, len(dims_map), fetched, failed


def main() -> int:
    parser = argparse.ArgumentParser(description="Update _data/*_dims.json tables incrementally.")
    parser.add_argument("--force", action="store_true", help="Re-fetch remote thought images even if cached.")
    args = parser.parse_args()

    p_chg, p_cnt = update_photo_dims()
    pr_chg, pr_cnt = update_project_dims()
    t_chg, t_cnt, t_fetched, t_failed = update_thought_dims(force=args.force)

    print(
        f"photo_dims.json:   {p_cnt:3d} entries ({'updated' if p_chg else 'unchanged'})\n"
        f"project_dims.json: {pr_cnt:3d} entries ({'updated' if pr_chg else 'unchanged'})\n"
        f"thought_dims.json: {t_cnt:3d} entries ({'updated' if t_chg else 'unchanged'}, "
        f"remote fetched={t_fetched}, failed={t_failed})"
    )
    return 1 if t_failed > 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
