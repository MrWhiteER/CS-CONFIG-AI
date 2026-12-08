"""Make left-right and up-down aim feel the same on a stretched picture.

A 4:3 picture (1280x960, 1500x1440 ...) stretched across a 16:9 panel makes
every game pixel wider than it is tall. CS2 turns the view by the same angle
per mouse count both ways (``m_yaw`` sideways, ``m_pitch`` up and down, 0.022
each), so on screen the view now slides sideways faster than it moves up and
down, by exactly the stretch:

    stretch = (panel width / panel height) / (game width / game height)

1.333 for 4:3 on 16:9. With black bars there is no stretch and nothing to do.

Two ways to make the axes match, both what the sensitivity calculators and the
long-standing community advice use ("m_yaw 0.0165" for 4:3 on 16:9):

* keep left-right, raise up-down:   m_pitch = m_yaw * stretch / y_scale
* keep up-down, lower left-right:   m_yaw   = m_pitch * y_scale / stretch

The first leaves turn distance (cm per 360) as it was, so flicks keep their
muscle memory; it is the one we recommend. Mouse DPI and sensitivity do not
change the ratio; they only feed the cm-per-360 numbers shown beside it.
Screen size in inches does not matter either: only its shape (pixels) does.

Values are static settings written to the config. Nothing here binds or spins.
"""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

DEFAULT_YAW = 0.022
DEFAULT_PITCH = 0.022
DEFAULT_SENS = 1.25
CM_PER_INCH = 2.54
# Below this the two axes are already within 0.5 %; calling it a mismatch
# would only nudge players into editing values for nothing.
TOLERANCE = 0.005


def stretch(native: Tuple[int, int], game: Tuple[int, int], fills: bool = True) -> float:
    """How much wider each game pixel is than tall on the panel. 1 = square."""
    nw, nh = native
    gw, gh = game
    if not (fills and nw > 0 and nh > 0 and gw > 0 and gh > 0):
        return 1.0
    return (nw / nh) / (gw / gh)


def cm_per_360(dpi: float, sens: float, factor: float) -> Optional[float]:
    if not (dpi and sens and factor):
        return None
    return 360.0 / (dpi * sens * abs(factor)) * CM_PER_INCH


def _r(value: float) -> float:
    return round(value, 6)


def suggest(*, native: Tuple[int, int], game: Tuple[int, int], fills: bool,
            sens: float = DEFAULT_SENS, yaw: float = DEFAULT_YAW,
            pitch: float = DEFAULT_PITCH, y_scale: float = 1.0,
            dpi: float = 0) -> Dict[str, Any]:
    """The numbers the card shows, and the two ways to fix a mismatch."""
    s = stretch(native, game, fills)
    y_scale = y_scale or 1.0
    # On-screen speed per mouse count, in panel pixels, up to a common factor.
    side, up = abs(yaw) * s, abs(pitch) * y_scale
    ratio = side / up if up else 1.0
    sign_pitch = -1.0 if pitch < 0 else 1.0        # keep an inverted mouse inverted
    sign_yaw = -1.0 if yaw < 0 else 1.0
    keep_side = {"m_yaw": _r(yaw), "m_pitch": _r(sign_pitch * abs(yaw) * s / y_scale)}
    keep_up = {"m_yaw": _r(sign_yaw * abs(pitch) * y_scale / s), "m_pitch": _r(pitch)}

    def turns(y: float, p: float) -> Dict[str, Optional[float]]:
        side_cm = cm_per_360(dpi, sens, y)
        up_cm = cm_per_360(dpi, sens, p * y_scale)
        return {"side": side_cm and round(side_cm, 1), "up": up_cm and round(up_cm, 1)}

    return {
        "stretch": round(s, 4),
        "stretched": abs(s - 1.0) > TOLERANCE,
        "ratio": round(ratio, 4),
        "matched": abs(ratio - 1.0) <= TOLERANCE,
        "now": {"m_yaw": _r(yaw), "m_pitch": _r(pitch), **turns(yaw, pitch)},
        "keep_side": {**keep_side, **turns(keep_side["m_yaw"], keep_side["m_pitch"])},
        "keep_up": {**keep_up, **turns(keep_up["m_yaw"], keep_up["m_pitch"])},
        "recommended": "keep_side",
    }


# ---------------------------------------------------------------------------
# Reading the machine (Windows); every part degrades to "unknown".
# ---------------------------------------------------------------------------

def _num(value: Any, default: float) -> float:
    try:
        return float(str(value).strip().strip('"'))
    except (TypeError, ValueError):
        return default


def read_convars(path) -> Dict[str, str]:
    """Mouse values from CS2's own saved in-game settings file."""
    import re

    out: Dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except (OSError, AttributeError):
        return out
    for name in ("sensitivity", "m_yaw", "m_pitch", "sensitivity_y_scale"):
        match = re.search(r'"%s"\s+"([^"]*)"' % name, text)
        if match:
            out[name] = match[1]
    return out


def mouse_values(scan, convars: Dict[str, str]) -> Dict[str, Any]:
    """Each value with where it came from: your config wins over the game's file."""
    defaults = {"sensitivity": DEFAULT_SENS, "m_yaw": DEFAULT_YAW,
                "m_pitch": DEFAULT_PITCH, "sensitivity_y_scale": 1.0}
    out: Dict[str, Any] = {}
    for name, default in defaults.items():
        found = scan.effective_setting(name) if scan is not None else None
        if found is not None:
            out[name] = {"value": _num(found.value, default), "from": "config", "file": found.file}
        elif name in convars:
            out[name] = {"value": _num(convars[name], default), "from": "game"}
        else:
            out[name] = {"value": default, "from": "default"}
    return out


def screen_state(video: Dict[str, str], running: bool) -> Dict[str, Any]:
    """Panel shape, the size CS2 draws at, and whether the picture fills."""
    try:
        from . import scaling, window
    except Exception:  # noqa: BLE001 - not Windows
        scaling = window = None

    info: Dict[str, Any] = {"running": running, "native": None, "game": None,
                            "game_from": None, "fills": None, "fills_from": None}
    try:
        w, h, _hz = window.registry_mode()
        info["native"] = [w, h]
    except Exception:  # noqa: BLE001 - not Windows, no display
        pass
    if running:
        try:
            found = window.find_game_window("cs2.exe")
            if found is not None and all(found.size):
                info["game"], info["game_from"] = list(found.size), "running"
        except Exception:  # noqa: BLE001
            pass
    if info["game"] is None:
        gw = int(_num(video.get("setting.defaultres"), 0))
        gh = int(_num(video.get("setting.defaultresheight"), 0))
        if gw and gh:
            info["game"], info["game_from"] = [gw, gh], "video"
    try:
        report = scaling.read()
        main = report.primary
        if report.available and main is not None and main.scaling != scaling.DEFAULT:
            info["fills"], info["fills_from"] = bool(main.fills), "nvidia"
    except Exception:  # noqa: BLE001
        pass
    return info


def mouse_dpi(mouse_status: Dict[str, Any]) -> int:
    for m in mouse_status.get("mice") or []:
        if m.get("dpi"):
            return int(m["dpi"])
    return int((mouse_status.get("settings") or {}).get("mouse_dpi") or 0)
