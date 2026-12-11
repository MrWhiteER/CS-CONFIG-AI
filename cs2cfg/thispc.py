"""Know which PC the app is running on, and its screens (Edy, Dec 2026).

The app keeps a few things that only make sense on the PC that made them:
the record of which Windows settings it changed (refresh rate per screen,
power plan, NVIDIA scaling...), the desktop mode it borrowed for a stretched
game, the game window it moved, Crosshair X's chosen screen. A portable copy
of the app, or a data folder carried over, used to bring those along and set
the home PC's values -- a 240 Hz refresh, a 1280x960 desktop -- on a PC whose
screens cannot do them.

So the app writes down an id for this PC and what its screens can do. When
the id changes, the other PC's records are set aside (renamed, never deleted,
never "put back" here) and everything is worked out again from this PC's own
screens. Nothing asks; the page only says, once, what it found.
"""

from __future__ import annotations

import json
import platform
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

RECORD = "this-pc.json"

# Files in the data folder that describe the PC they were written on.
MACHINE_FILES = ("pc-originals.json", "desktop_mode.json", "window_state.json")
# Preferences that describe this PC's hardware rather than the player.
MACHINE_PREFS = ("nvidia_manual", "last_target", "last_target_fingerprint")

_last: Dict[str, Any] = {}


def _data_dir() -> Path:
    from .paths import user_data_dir

    return user_data_dir()


def pc_id() -> str:
    """Windows' own id for this install, else the PC's name."""
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Cryptography", 0,
                            winreg.KEY_READ | getattr(winreg, "KEY_WOW64_64KEY", 0)) as key:
            value, _ = winreg.QueryValueEx(key, "MachineGuid")
            if value:
                return str(value).lower()
    except (ImportError, OSError):
        pass
    return "name:" + (platform.node() or "unknown").lower()


def pc_name() -> str:
    return platform.node() or "This PC"


def screens(found: Optional[list] = None) -> List[Dict[str, Any]]:
    """Every screen: its size now, its biggest size and the most Hz it can do."""
    if found is None:
        from . import displays

        try:
            found = displays.list_displays()
        except Exception:
            found = []
    out = []
    for d in found:
        rates = d.rates or {}
        native = max(rates, key=lambda s: (s[0] * s[1], s[0])) if rates else None
        top = max((r for v in rates.values() for r in v), default=0)
        cur = d.current
        out.append({
            "device": d.device,
            "name": d.name,
            "primary": bool(d.primary),
            "width": cur.width if cur else 0,
            "height": cur.height if cur else 0,
            "refresh": cur.refresh if cur else 0,
            "native": list(native) if native else [],
            "max_refresh": int(top),
            "max_refresh_native": int(max(rates.get(native, [0]))) if native else 0,
        })
    out.sort(key=lambda s: (not s["primary"], s["device"]))
    return out


def best_screen(found: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """The screen made for games: most Hz, the main one on a tie."""
    if not found:
        return None
    return max(found, key=lambda s: (s["max_refresh"], s["primary"]))


def _shape(found: List[Dict[str, Any]]) -> List[list]:
    return [[s["device"], s["primary"], s["native"], s["max_refresh"]] for s in found]


def load() -> Dict[str, Any]:
    try:
        held = json.loads((_data_dir() / RECORD).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return held if isinstance(held, dict) else {}


def _save(record: Dict[str, Any]) -> None:
    path = _data_dir() / RECORD
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(record, indent=1), encoding="utf-8")


def _set_aside(old_id: str) -> List[str]:
    """Rename the other PC's records so nothing here acts on them."""
    moved = []
    tag = "".join(c for c in old_id if c.isalnum())[:12] or "other"
    for name in MACHINE_FILES:
        path = _data_dir() / name
        if not path.exists():
            continue
        target = path.with_name(f"{path.stem}.other-pc-{tag}{path.suffix}")
        try:
            if target.exists():
                target.unlink()
            path.rename(target)
            moved.append(name)
        except OSError:
            continue
    return moved


def _snapshot_elsewhere(now: List[Dict[str, Any]]) -> bool:
    """True when the saved first-run snapshot names screen modes this PC lacks."""
    try:
        data = json.loads((_data_dir() / "pc-originals.json").read_text(encoding="utf-8"))
        saved = (data.get("first_run") or {}).get("refresh") or {}
    except (OSError, ValueError, AttributeError):
        return False
    here = {s["device"]: s for s in now}
    fits = 0
    for device, mode in saved.items():
        screen = here.get(device)
        if screen is None:
            continue
        try:
            w, h, hz = (int(v) for v in mode)
        except (TypeError, ValueError):
            fits += 1
            continue
        native = screen["native"] or [screen["width"], screen["height"]]
        if w * h <= native[0] * native[1] and hz <= screen["max_refresh"]:
            fits += 1
    # Only when no saved screen could be one of these: a screen unplugged on
    # the same PC must not cost it the record of what to put back.
    return bool(saved) and fits == 0


def _drop_machine_prefs(load_prefs, save_prefs) -> List[str]:
    prefs = load_prefs()
    dropped = [k for k in MACHINE_PREFS if k in prefs]
    for key in dropped:
        prefs.pop(key, None)
    if dropped:
        save_prefs(prefs)
    return dropped


def check(found: Optional[List[Dict[str, Any]]] = None, *, load_prefs=None,
          save_prefs=None, ident: Optional[str] = None) -> Dict[str, Any]:
    """Run once at start, before any saved PC setting is set again.

    ``state`` is ``same``, ``first`` (nothing written down yet), ``new_pc``
    (written down on another PC) or ``screens`` (same PC, screens changed).
    """
    global _last
    if load_prefs is None or save_prefs is None:
        from .cli import load_prefs as lp, save_prefs as sp

        load_prefs, save_prefs = load_prefs or lp, save_prefs or sp
    ident = ident or pc_id()
    now = screens() if found is None else found
    held = load()
    result: Dict[str, Any] = {"state": "same", "pc": pc_name(), "screens": now,
                              "game_screen": best_screen(now)}
    if not held:
        # Records from before this file existed belong to this PC, unless
        # they were plainly written for screens that are not here (a data
        # folder carried over from another PC by an older version).
        if now and _snapshot_elsewhere(now):
            result.update(state="new_pc", from_pc="another PC",
                          set_aside=_set_aside("unknown"),
                          dropped=_drop_machine_prefs(load_prefs, save_prefs))
        else:
            result["state"] = "first"
    elif held.get("id") != ident:
        result.update(state="new_pc", from_pc=held.get("name") or "another PC",
                      set_aside=_set_aside(str(held.get("id") or "")),
                      dropped=_drop_machine_prefs(load_prefs, save_prefs))
    elif _shape(held.get("screens") or []) != _shape(now) and now:
        result["state"] = "screens"
    if result["state"] != "same" or not held.get("screens"):
        record = {"id": ident, "name": pc_name(), "screens": now, "at": time.time()}
        if result["state"] == "new_pc":
            record["moved_from"] = result["from_pc"]
            record["moved_at"] = time.time()
        elif held.get("moved_from"):
            record["moved_from"], record["moved_at"] = held["moved_from"], held.get("moved_at")
        if result["state"] != "new_pc" and held.get("game_screen"):
            record["game_screen"] = held["game_screen"]
        try:
            _save(record)
        except OSError:
            pass
    _last = result
    return result


def game_screen_choice() -> str:
    """The screen the player picked for CS2 on this PC ('' = Windows main)."""
    return str(load().get("game_screen") or "")


def game_device() -> Optional[str]:
    """Windows name of the picked screen, or None for the main screen.

    None also when the picked screen is not plugged in now, so a laptop away
    from its second screen still plays on the one it has.
    """
    chosen = game_screen_choice()
    if not chosen:
        return None
    try:
        from . import displays

        here = {d.device: d for d in displays.list_displays()}
    except Exception:
        return None
    found = here.get(chosen)
    if found is None or found.primary:
        return None
    return chosen


def set_game_screen(device: str) -> Dict[str, Any]:
    """Remember the player's pick for this PC only; never synced."""
    now = screens()
    if device and device not in {s["device"] for s in now}:
        raise ValueError("That screen is not connected.")
    record = load() or {"id": pc_id(), "name": pc_name(), "screens": now, "at": time.time()}
    record["game_screen"] = device or ""
    _save(record)
    return {"ok": True, "game_screen": device or ""}


def last() -> Dict[str, Any]:
    """What the start-up check found, for the page."""
    return dict(_last)


def summary(result: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Short, plain lines for the page about this PC and its screens."""
    result = result if result is not None else (_last or check())
    lines = []
    chosen = game_screen_choice()
    for s in result.get("screens") or []:
        size = "x".join(str(v) for v in s["native"]) if s["native"] else f"{s['width']}x{s['height']}"
        picked = s["device"] == chosen if chosen else s["primary"]
        lines.append({"device": s["device"], "main": s["primary"], "size": size,
                      "hz": s["max_refresh"], "now_hz": s["refresh"], "picked": picked,
                      "fastest": s is result.get("game_screen")})
    text = ""
    if result.get("state") == "new_pc":
        text = f"New PC found. Settings from {result.get('from_pc')} were not used here."
    elif result.get("state") == "screens":
        text = "Screens changed. Set up for the new ones."
    elif result.get("state") == "first":
        # First start of this version on this PC: nothing came from another
        # PC, but say what was found, so the player knows it looked.
        text = f"{result.get('pc') or 'This PC'} checked. Pick the CS2 screen under Play."
    return {"state": result.get("state"), "pc": result.get("pc"), "text": text, "screens": lines}
