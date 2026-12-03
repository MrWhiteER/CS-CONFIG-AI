"""The other programs this app started, closed again when the app is quit.

Edy (Dec 2026): quitting the app also closes what it opened -- Crosshair X,
the FACEIT client, FACEIT Anti-Cheat, any companion. Only programs the app
itself started; one that was already running, or that the player opened
themselves, is left alone.

The list is kept in a small file, not only in memory, so the watcher that
runs after the app has gone (``cs2cfg pc-guard``) can close them too when the
app crashed or was killed.

One exception, on purpose: FACEIT is never closed while CS2 is still running.
Closing the anti-cheat in the middle of a match drops the player from it, and
that costs them far more than a program left open. Those wait until the game
is closed (the watcher does that part).
"""

from __future__ import annotations

import json
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

GAME_EXE = "cs2.exe"
# Closing these under a running game kicks the player from a FACEIT match.
KEEP_WHILE_GAME = frozenset({"faceit.exe", "faceitclient.exe"})
STOP_WAIT = 6.0
_CREATE_NO_WINDOW = 0x08000000
_lock = threading.Lock()


def store_path() -> Path:
    from .paths import user_data_dir

    return user_data_dir() / "launched-apps.json"


def _load() -> List[Dict[str, str]]:
    try:
        data = json.loads(store_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(data, list):
        return []
    return [d for d in data if isinstance(d, dict) and d.get("exe")]


def _save(items: List[Dict[str, str]]) -> None:
    path = store_path()
    try:
        if not items:
            path.unlink(missing_ok=True)
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_text(json.dumps(items), encoding="utf-8")
        tmp.replace(path)
    except OSError:
        pass


def _running() -> frozenset:
    from . import companions

    companions.forget_running()
    return companions._all_running()


def note(exe_name: str, name: str = "") -> None:
    """Remember that this app just started ``exe_name``."""
    exe_name = str(exe_name or "").replace("\\", "/").rsplit("/", 1)[-1]
    if not exe_name:
        return
    with _lock:
        items = _load()
        if not any(i["exe"].lower() == exe_name.lower() for i in items):
            items.append({"exe": exe_name, "name": name or Path(exe_name).stem})
            _save(items)


def listed() -> List[Dict[str, str]]:
    return _load()


def on_app_start() -> None:
    """Drop entries for programs that are no longer running: whatever is
    started from now on under that name was not started by an older run."""
    with _lock:
        items = _load()
        if not items:
            return
        up = _running()
        _save([i for i in items if i["exe"].lower() in up])


def _stop(exe_name: str, running: Callable[[str], bool]) -> bool:
    """Ask it to close, then insist. True once it is gone."""
    if sys.platform != "win32":
        return not running(exe_name)
    for force in (False, True):
        args = ["taskkill", "/IM", exe_name, "/T"] + (["/F"] if force else [])
        try:
            subprocess.run(args, capture_output=True, timeout=15,
                           creationflags=_CREATE_NO_WINDOW)
        except (OSError, subprocess.SubprocessError):
            pass
        deadline = time.monotonic() + STOP_WAIT / 2
        while time.monotonic() < deadline:
            if not running(exe_name):
                return True
            time.sleep(0.25)
    return False


def close_all(wait_for_game: bool = False, poll: float = 5.0,
              stop_waiting: Callable[[], bool] = lambda: False,
              sleep: Callable[[float], None] = time.sleep,
              names: Optional[Callable[[], frozenset]] = None,
              stopper: Optional[Callable[[str], bool]] = None) -> Dict[str, Any]:
    """Close every program on the list that is still running.

    FACEIT stays while CS2 runs; with ``wait_for_game`` this waits for the
    game to close and then closes it (stopping early if ``stop_waiting``).
    Never raises.
    """
    names = names or _running
    closed: List[str] = []
    failed: List[str] = []
    kept: List[str] = []
    try:
        with _lock:
            items = _load()
        while True:
            up = names()
            game = GAME_EXE in up
            kept = []
            left: List[Dict[str, str]] = []
            for item in items:
                exe = item["exe"].lower()
                if exe not in up:
                    continue
                if game and exe in KEEP_WHILE_GAME:
                    kept.append(item["name"])
                    left.append(item)
                    continue
                stop = stopper or (lambda e: _stop(e, lambda n: n.lower() in names()))
                if stop(item["exe"]):
                    closed.append(item["name"])
                else:
                    failed.append(item["name"])
            items = left
            with _lock:
                _save(items)
            if not (wait_for_game and items) or stop_waiting():
                break
            sleep(poll)
    except Exception as exc:  # never in the way of the app closing
        return {"ok": False, "error": str(exc), "closed": closed}
    return {"ok": True, "closed": closed, "failed": failed, "kept": kept}
