"""The real map pictures, read from the player's own CS2 install.

CS2 ships a loading-screen picture for every map at
``panorama/images/map_icons/screenshots/<size>/<map>_png.vtex_c`` inside
``pak01_dir.vpk``: the loading screen itself shows the ``1080p`` one (its
script, ``panorama/scripts/loadingscreen.js``, builds that path). Stats uses
that same picture as each match card's banner, at 720p (identical shot,
half the bytes, still sharp at banner size). Each of those compiled files is a short Source 2 header
followed by an ordinary PNG, so the picture is cut out as-is: no decoding,
no extra tools. The app ships none of Valve's pictures itself; a PC without
CS2 gets the plain fallback card instead.

Cut-out pictures are kept in the app's data folder and redone when the game
updates (the VPK's modification time moves).
"""

from __future__ import annotations

import re
import threading
import time
import urllib.request
from pathlib import Path
from typing import Optional

from . import maps, vpk

FOLDER = "panorama/images/map_icons/screenshots/"
# The loading-screen picture, sharp enough for a wide banner; 360p is a
# low-detail thumbnail and only a last resort (a few maps have nothing else).
SIZES = ("720p", "1080p", "360p")
CACHE = "map-banners"   # new folder: old 360p cut-outs stay unused
PNG_START = b"\x89PNG\r\n\x1a\n"
PNG_END = b"IEND\xaeB`\x82"
_SAFE = re.compile(r"^[a-z0-9_]{2,48}$")
_lock = threading.Lock()


def _entry(index, map_id: str):
    for size in SIZES:
        entry = index.get(f"{FOLDER}{size}/{map_id}_png.vtex_c")
        if entry is not None:
            return entry
    return None


def cut_png(data: bytes) -> Optional[bytes]:
    """The PNG inside one compiled texture, or None when there is none."""
    start = data.find(PNG_START)
    if start < 0:
        return None
    end = data.find(PNG_END, start)
    if end < 0:
        return None
    return data[start:end + len(PNG_END)]


def picture(dir_vpk: Optional[Path], cache_dir: Path, map_id: str) -> Optional[Path]:
    """A PNG file with the map's real picture, or None (no CS2, unknown map)."""
    key = maps.canonical(map_id)
    if not _SAFE.match(key or ""):
        return None
    cache = Path(cache_dir) / CACHE
    out = cache / f"{key}.png"
    missing = cache / f"{key}.none"
    try:
        stamp = dir_vpk.stat().st_mtime if dir_vpk is not None else 0
    except OSError:
        stamp = 0
    with _lock:
        for done in (out, missing):
            try:
                if done.is_file() and (not stamp or done.stat().st_mtime >= stamp):
                    return out if done is out else None
            except OSError:
                pass
        if not stamp:
            return None
        try:
            index = vpk.read_index(dir_vpk)
            entry = _entry(index, key)
            png = cut_png(vpk.read_file(dir_vpk, entry)) if entry is not None else None
            cache.mkdir(parents=True, exist_ok=True)
            if png is None:
                missing.write_bytes(b"")
                return None
            tmp = out.with_suffix(".tmp")
            tmp.write_bytes(png)
            tmp.replace(out)
            missing.unlink(missing_ok=True)
            return out
        except (OSError, vpk.VpkError):
            return None


# No CS2 on this PC: the public community set at github.com/ghostcap-gaming/
# cs2-map-images (16:9 map screenshots "for your CS2-related projects",
# incl. many community maps). Fetched on first use and kept on this PC only;
# the app itself still ships none of these pictures.
ONLINE = "https://raw.githubusercontent.com/ghostcap-gaming/cs2-map-images/main/cs2/{}.png"
# Second source, also owner-picked: github.com/MurkyYT/cs2-map-icons, auto-
# extracted from each CS2 update: the loading-screen shots and the map logos.
ONLINE_SHOT = "https://raw.githubusercontent.com/MurkyYT/cs2-map-icons/main/images/thumbs/{}_png.png"
ONLINE_LOGO = "https://raw.githubusercontent.com/MurkyYT/cs2-map-icons/main/images/{}.png"
JPEG_START = b"\xff\xd8\xff"
ONLINE_MAX = 4 * 1024 * 1024
ONLINE_RETRY = 24 * 3600        # a map not in the set is asked again after a day


def online_picture(cache_dir: Path, map_id: str, timeout: float = 8.0) -> Optional[Path]:
    """The map's picture from the community sets, or None (offline, not there)."""
    return (_online(cache_dir, map_id, ONLINE, "online", timeout)
            or _online(cache_dir, map_id, ONLINE_SHOT, "online-shot", timeout))


def online_logo(cache_dir: Path, map_id: str, timeout: float = 8.0) -> Optional[Path]:
    """The map's logo (the badge CS2 shows in map lists), downloaded, or None."""
    return _online(cache_dir, map_id, ONLINE_LOGO, "online-logo", timeout)


def _online(cache_dir: Path, map_id: str, url: str, folder: str,
            timeout: float) -> Optional[Path]:
    key = maps.canonical(map_id)
    if not _SAFE.match(key or ""):
        return None
    cache = Path(cache_dir) / CACHE / folder
    out = cache / f"{key}.png"
    missing = cache / f"{key}.none"
    with _lock:
        if out.is_file():
            return out
        try:
            if missing.is_file() and time.time() - missing.stat().st_mtime < ONLINE_RETRY:
                return None
        except OSError:
            pass
    try:
        request = urllib.request.Request(url.format(key), headers={"User-Agent": "cs2cfg"})
        with urllib.request.urlopen(request, timeout=timeout) as answer:
            png = answer.read(ONLINE_MAX + 1)
    except Exception as exc:
        # 404 = not in the set: remember it; a network error is tried next time.
        if getattr(exc, "code", None) == 404:
            try:
                cache.mkdir(parents=True, exist_ok=True)
                missing.write_bytes(b"")
            except OSError:
                pass
        return None
    # Some of the set's ".png" files are really JPEG or WebP; all are fine.
    if len(png) > ONLINE_MAX or content_type(png) in (None, "image/svg+xml"):
        return None
    with _lock:
        try:
            cache.mkdir(parents=True, exist_ok=True)
            tmp = out.with_suffix(".tmp")
            tmp.write_bytes(png)
            tmp.replace(out)
            missing.unlink(missing_ok=True)
            return out
        except OSError:
            return None


def content_type(data: bytes) -> Optional[str]:
    """The picture's real type (the community set mixes them), or None."""
    if data.startswith(PNG_START):
        return "image/png"
    if data.startswith(JPEG_START):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.lstrip()[:4] == b"<svg":
        return "image/svg+xml"
    return None


LOGO_FOLDER = "panorama/images/map_icons/"


def logo(dir_vpk: Optional[Path], cache_dir: Path, map_id: str) -> Optional[Path]:
    """The map's logo out of CS2 itself (map_icon_<map>.vsvg_c: plain SVG)."""
    key = maps.canonical(map_id)
    if not _SAFE.match(key or ""):
        return None
    cache = Path(cache_dir) / CACHE
    out = cache / f"logo-{key}.svg"
    missing = cache / f"logo-{key}.none"
    try:
        stamp = dir_vpk.stat().st_mtime if dir_vpk is not None else 0
    except OSError:
        stamp = 0
    with _lock:
        for done in (out, missing):
            try:
                if done.is_file() and (not stamp or done.stat().st_mtime >= stamp):
                    return out if done is out else None
            except OSError:
                pass
        if not stamp:
            return None
        try:
            entry = vpk.read_index(dir_vpk).get(f"{LOGO_FOLDER}map_icon_{key}.vsvg_c")
            svg = cut_svg(vpk.read_file(dir_vpk, entry)) if entry is not None else None
            cache.mkdir(parents=True, exist_ok=True)
            if svg is None:
                missing.write_bytes(b"")
                return None
            tmp = out.with_suffix(".tmp")
            tmp.write_bytes(svg)
            tmp.replace(out)
            missing.unlink(missing_ok=True)
            return out
        except (OSError, vpk.VpkError):
            return None


# Game-mode icons, from the same files: each ``.vsvg_c`` holds plain SVG text.
ICON_FOLDER = "panorama/images/icons/ui/"
MODE_ICONS = {
    "premier": "premier",            # a wide "Premier" wordmark, not a square
    "competitive": "competitive",
    "wingman": "scrimcomp2v2",
    "casual": "casual",
    "deathmatch": "deathmatch",
    "retakes": "retakes",
    "arms-race": "gungameprogressive",
}


def cut_svg(data: bytes) -> Optional[bytes]:
    start = data.find(b"<svg")
    end = data.rfind(b"</svg>")
    if start < 0 or end < start:
        return None
    svg = data[start:end + len(b"</svg>")]
    if b"xmlns=" not in svg[:300]:
        # A picture in an <img> only draws with the SVG namespace stated.
        svg = b'<svg xmlns="http://www.w3.org/2000/svg"' + svg[4:]
    return svg


def mode_icon(dir_vpk: Optional[Path], cache_dir: Path, mode: str) -> Optional[Path]:
    """The game's own SVG icon for a mode ("Premier", "Wingman"...), or None."""
    key = re.sub(r"[^a-z]+", "-", maps.mode(mode).lower()).strip("-")
    name = MODE_ICONS.get(key)
    if not name:
        return None
    cache = Path(cache_dir) / "map-art"
    out = cache / f"mode-{key}.svg"
    try:
        stamp = dir_vpk.stat().st_mtime if dir_vpk is not None else 0
    except OSError:
        stamp = 0
    with _lock:
        try:
            if out.is_file() and (not stamp or out.stat().st_mtime >= stamp):
                return out
        except OSError:
            pass
        if not stamp:
            return None
        try:
            index = vpk.read_index(dir_vpk)
            entry = index.get(f"{ICON_FOLDER}{name}.vsvg_c") or \
                vpk.find(index, f"icons/ui/{name}.vsvg_c")
            svg = cut_svg(vpk.read_file(dir_vpk, entry)) if entry is not None else None
            if svg is None:
                return None
            cache.mkdir(parents=True, exist_ok=True)
            tmp = out.with_suffix(".tmp")
            tmp.write_bytes(svg)
            tmp.replace(out)
            return out
        except (OSError, vpk.VpkError):
            return None
