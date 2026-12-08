"""Machine-wide overlay preferences; reading defaults starts no resources."""

from __future__ import annotations

from .layout import IDS, validate

FIELDS = ("fps", "one_percent_low", "frame_time_ms", "cpu_percent", "gpu_percent", "gpu_temp_c")
CORNERS = ("top_left", "top_right", "bottom_left", "bottom_right")
CARD_PLACES = ("top_left", "top_right", "middle_left", "middle_right", "bottom_left", "bottom_right")
CARD_SIZES = {"small": 0.8, "normal": 1.0, "large": 1.3}
MARK_SIZES = ("small", "normal", "large")
FEET_ICONS = ("feet", "dot", "pin")
AIM_ICONS = ("ring", "crosshair", "dot")
DEFAULTS = {
    "overlay_dim_game": True,
    "overlay_glass": True,
    "overlay_sounds": True,
    "overlay_sound_ambient": True,
    "overlay_sound_volume": 40,
    "overlay_layout": {},
    "overlay_tools": [key for key in IDS if key != 'lineups'],
    "overlay_enabled": False,
    "overlay_lineups_round_start": True,
    "overlay_lineups_card_place": "top_left",
    "overlay_lineups_card_size": "normal",
    "overlay_lineups_mark_size": "normal",
    "overlay_lineups_feet_icon": "feet",
    "overlay_lineups_aim_icon": "ring",
    "overlay_lineups_picture_key": "F8",
    "overlay_lineups_create_key": "F9",
    "overlay_hide_in_rounds": False,
    "overlay_always_visible": False,
    "overlay_hide_from_capture": True,
    "overlay_corner": "top_left",
    "overlay_fields": list(FIELDS),
    "overlay_hotkey": "Ctrl+Alt+O",
    "overlay_panel_hotkey": "Ctrl+Alt+P",
    "overlay_sign_out_hint_dismissed": False,
}


def hotkey(value: str) -> tuple[int, int]:
    """Parse a modifier chord accepted by RegisterHotKey, with no repeat."""
    parts = str(value).split("+")
    modifiers = {"ctrl": 2, "alt": 1, "shift": 4}
    if len(parts) < 2 or len(parts) > 4:
        raise ValueError("Use Ctrl, Alt or Shift plus a letter, digit or F1-F24.")
    keys = [part.strip().casefold() for part in parts]
    if len(set(keys[:-1])) != len(keys[:-1]) or any(k not in modifiers for k in keys[:-1]):
        raise ValueError("Use Ctrl, Alt or Shift once each.")
    key = keys[-1].upper()
    if len(key) == 1 and key.isascii() and key.isalnum():
        code = ord(key)
    elif key.startswith("F") and key[1:].isdigit() and 1 <= int(key[1:]) <= 24:
        code = 0x70 + int(key[1:]) - 1
    else:
        raise ValueError("Use a letter, digit or F1-F24.")
    return 0x4000 | sum(modifiers[k] for k in keys[:-1]), code


def read(ui: dict | None = None, *, strict: bool = False) -> dict:
    ui = ui or {}
    import copy
    out = copy.deepcopy(DEFAULTS)
    for key in DEFAULTS:
        if key not in ui:
            continue
        value = ui[key]
        valid = True
        if key == "overlay_layout":
            try:
                value = validate(value)
            except ValueError:
                valid = False
        elif key == "overlay_tools":
            valid = (isinstance(value, list) and all(isinstance(v, str) and v in IDS for v in value)
                     and len(set(value)) == len(value) and "settings" in value)
            if valid:
                value = list(value)
        elif key in ('overlay_lineups_picture_key', 'overlay_lineups_create_key'):
            valid = isinstance(value, str) and value in tuple('F'+str(n) for n in range(6, 12))
        elif isinstance(DEFAULTS[key], bool):
            valid = isinstance(value, bool)
        elif key == "overlay_sound_volume":
            valid = isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 100
        elif key == "overlay_corner":
            valid = value in CORNERS
        elif key == "overlay_lineups_card_place":
            valid = value in CARD_PLACES
        elif key == "overlay_lineups_card_size":
            valid = value in CARD_SIZES
        elif key == "overlay_lineups_mark_size":
            valid = value in MARK_SIZES
        elif key == "overlay_lineups_feet_icon":
            valid = value in FEET_ICONS
        elif key == "overlay_lineups_aim_icon":
            valid = value in AIM_ICONS
        elif key == "overlay_fields":
            valid = (isinstance(value, list) and bool(value)
                     and all(isinstance(v, str) and v in FIELDS for v in value))
            if valid:
                value = list(dict.fromkeys(value))
        else:
            try:
                hotkey(value)
                valid = isinstance(value, str)
            except ValueError:
                valid = False
        if not valid:
            if strict:
                if key in ('overlay_lineups_picture_key', 'overlay_lineups_create_key'):
                    raise ValueError('Choose a picture key from the list.')
                raise ValueError(f"Invalid {key}.")
            continue
        out[key] = value
    if strict and hotkey(out["overlay_hotkey"]) == hotkey(out["overlay_panel_hotkey"]):
        raise ValueError("HUD and panel shortcuts must be different.")
    reserved = {out[k].split('+')[-1].strip().upper() for k in ('overlay_hotkey', 'overlay_panel_hotkey')}
    for name, preferred in (('overlay_lineups_picture_key', 'F8'), ('overlay_lineups_create_key', 'F9')):
        if out[name] in reserved:
            if strict:
                raise ValueError('Picture keys and overlay shortcuts must use different keys.')
            out[name] = next(k for k in (preferred, 'F6', 'F7', 'F8', 'F9', 'F10', 'F11') if k not in reserved)
        reserved.add(out[name])
    return out
