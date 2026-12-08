"""Keep CS2's sound playing while the overlay panel is open.

Opening the panel moves focus to our window, and CS2 mutes itself when it
loses focus (``snd_mute_losefocus 1``, its default). With the overlay on, the
player's saved convars get ``snd_mute_losefocus "0"``. CS2 reads that file at
start, so this is written only while CS2 is closed; the game then keeps the
value and saves it back itself.
"""

from __future__ import annotations

import re
from pathlib import Path

NAME = "snd_mute_losefocus"
_LINE = re.compile(r'("snd_mute_losefocus"\s+")(\d+)(")', re.IGNORECASE)
_CONVARS = re.compile(r'("convars"\s*\r?\n?\s*\{[ \t]*\r?\n)', re.IGNORECASE)


def updated(text: str) -> str | None:
    """The file's text with sound kept on, or None when nothing changes."""
    match = _LINE.search(text)
    if match:
        if match.group(2) == "0":
            return None
        return text[:match.start(2)] + "0" + text[match.end(2):]
    block = _CONVARS.search(text)
    if not block:
        return None
    newline = "\r\n" if "\r\n" in text else "\n"
    return text[:block.end()] + f'\t\t"{NAME}"\t\t"0"{newline}' + text[block.end():]


def keep_on(path: Path, *, game_running: bool) -> str:
    """'on' already set, 'set' written now, 'later' CS2 open, 'missing' no file."""
    path = Path(path)
    try:
        raw = path.read_bytes()
    except OSError:
        return "missing"
    text = raw.decode("utf-8", errors="replace")
    new = updated(text)
    if new is None:
        return "on" if _LINE.search(text) else "missing"
    if game_running:
        return "later"
    try:
        path.write_bytes(new.encode("utf-8"))
    except OSError:
        return "later"
    return "set"
