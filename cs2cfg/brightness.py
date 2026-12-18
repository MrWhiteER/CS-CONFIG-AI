"""Offer to keep a brightness changed inside CS2.

The player's config sets ``r_fullscreen_gamma`` at every launch, so a
brightness moved in the game's own menu (to 110%, say) is put back the next
time the game starts. CS2 does save the new value -- into
``cs2_machine_convars.vcfg`` in the account's userdata folder -- so this module
compares that saved value with where the session started and, when they
differ, the page offers once to write it into the config.

Rules this keeps:

* Only a settled file is read. CS2 rewrites the file several times while it
  runs; a read is ignored while the file is younger than a couple of seconds,
  if it changes while being read, or if it does not parse (a partial write).
* A rewrite with the same value is not a change.
* Nothing is written without the player saying yes. A "no" is remembered for
  that exact change (config value -> game value), so it is never asked again.
* Per Steam account: each account has its own baseline and its own answers.

Reads are a stat, a small file read and a parse; nothing here touches the game.
"""

from __future__ import annotations

import json
import re
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from . import gamewatch
from .kb import user_data_dir

GAMMA = "r_fullscreen_gamma"
MACHINE_FILE = "cs2_machine_convars.vcfg"
# CS2 touches the file in bursts; a file younger than this may be half written.
SETTLE_SECONDS = 2.0
_KEEP_ANSWERS = 30
_lock = threading.Lock()


def store_path() -> Path:
    return user_data_dir() / "brightness.json"


def _load() -> Dict[str, Any]:
    try:
        data = json.loads(store_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(data: Dict[str, Any]) -> None:
    path = store_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
    tmp.replace(path)


def _number(value: Optional[str]) -> Optional[float]:
    try:
        return float(str(value).strip().strip('"'))
    except (TypeError, ValueError):
        return None


def same(one: Optional[str], two: Optional[str]) -> bool:
    a, b = _number(one), _number(two)
    if a is None or b is None:
        return False
    return abs(a - b) < 1e-4


def norm(value: Optional[str]) -> str:
    number = _number(value)
    return "" if number is None else f"{number:.4f}"


# -- what the game saved ------------------------------------------------------

def read_stable(folder: Path, now: Optional[float] = None,
                settle: float = SETTLE_SECONDS) -> Tuple[str, Optional[str], float]:
    """CS2's saved brightness, only once the file is quiet.

    Returns ``(state, value, mtime)``. ``state`` is ``"ok"``, ``"settling"``
    (written moments ago, changing under the read, or unreadable -- a partial
    write) or ``"missing"`` (no file, or the game never saved a brightness).
    """
    path = Path(folder) / MACHINE_FILE
    try:
        first = path.stat()
    except OSError:
        return "missing", None, 0.0
    clock = time.time() if now is None else now
    if clock - first.st_mtime < settle:
        return "settling", None, first.st_mtime
    found = gamewatch._read_map(path, ("config", "convars"))
    try:
        second = path.stat()
    except OSError:
        return "settling", None, first.st_mtime
    if (first.st_mtime, first.st_size) != (second.st_mtime, second.st_size):
        return "settling", None, second.st_mtime
    if found is None:
        return "settling", None, first.st_mtime
    value = next((v for k, v in found.items() if k.lower() == GAMMA), None)
    if value is None:
        return "missing", None, first.st_mtime
    if _number(value) is None:
        return "settling", None, first.st_mtime
    return "ok", str(value), first.st_mtime


# -- what the config says -----------------------------------------------------

def config_value(result) -> Dict[str, Any]:
    """Where the player's config sets brightness at startup.

    ``{"state": "set", "value", "file", "line", "path"}`` when a startup file
    sets it, ``{"state": "unset", "file"}`` when nothing does (``file`` is
    where a new line would go), ``{"state": "scripted"}`` when a bind or alias
    changes it (the saved value is then wherever the last key press left it).
    """
    if result is None:
        return {"state": "none"}
    from . import cfgscan

    scripted = " ".join(
        [a.body for defs in result.aliases.values() for a in defs]
        + [b.body for defs in result.binds.values() for b in defs]
    ).lower()
    if re.search(r"\b" + re.escape(GAMMA) + r"\b", scripted):
        return {"state": "scripted"}
    in_chain = {relative for relative, _ in result.exec_chain}
    defs = [d for d in result.settings.get(GAMMA, []) if d.file in in_chain]
    if not defs:
        if result.settings.get(GAMMA):
            # Set only in a file that does not run at startup (a match
            # profile). Writing there would not make it stick either.
            return {"state": "elsewhere"}
        return {"state": "unset", "file": cfgscan.default_target(result) or ""}
    effective = sorted(defs, key=lambda d: d.order)[-1]
    config = next((c for c in result.files.values() if c.relative == effective.file), None)
    return {"state": "set", "value": effective.value, "file": effective.file,
            "line": effective.line, "path": str(config.path) if config else ""}


def percent(value: Optional[str]) -> Optional[int]:
    """The game menu's percentage for a gamma value, from the catalogue."""
    number = _number(value)
    if number is None:
        return None
    try:
        data = json.loads((Path(__file__).with_name("knowledge") / "cfg_settings.json")
                          .read_text(encoding="utf-8"))
        (a, pa), (b, pb) = data["settings"][GAMMA]["percent"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return int(round(pa + (number - a) * (pb - pa) / (b - a)))


# -- the decision -------------------------------------------------------------

def _account(data: Dict[str, Any], account: str) -> Dict[str, Any]:
    entry = data.setdefault(str(account), {})
    entry.setdefault("declined", [])
    return entry


def check(account: str, folder: Path, result, game_running: bool,
          now: Optional[float] = None) -> Dict[str, Any]:
    """Whether to offer saving a brightness changed in the game.

    Also keeps the baseline: while CS2 is closed and there is nothing to
    offer, the baseline follows the value the next launch will start with
    (the config's, or the game's own when the config does not set one). So
    the baseline a session is compared with is always its pre-launch value.
    """
    account = str(account)
    state, saved, saved_at = read_stable(folder, now)
    if state != "ok":
        return {"state": state}
    cfg = config_value(result)
    if cfg["state"] in ("none", "scripted", "elsewhere"):
        return {"state": cfg["state"]}

    with _lock:
        data = _load()
        entry = _account(data, account)
        startup = cfg["value"] if cfg["state"] == "set" else entry.get("baseline")
        baseline = entry.get("baseline") if game_running else startup
        if baseline is None:
            baseline = startup
        if baseline is None:
            # First look at this account: nothing to compare yet.
            if not game_running:
                entry["baseline"] = saved
                entry["taken"] = time.time()
                _save(data)
            return {"state": "quiet", "value": saved}

        if cfg["state"] == "set":
            # A config edited after the game last saved is the newer choice.
            try:
                if cfg["path"] and Path(cfg["path"]).stat().st_mtime >= saved_at:
                    return _settle(data, entry, game_running, startup, saved)
            except OSError:
                pass
            if same(cfg["value"], saved):
                return _settle(data, entry, game_running, startup, saved)

        if same(baseline, saved):
            return _settle(data, entry, game_running, startup, saved)

        key = [norm(baseline), norm(saved)]
        if key in entry["declined"]:
            return _settle(data, entry, game_running, startup, saved, declined=True)

    return {
        "state": "offer",
        "account": account,
        "from": str(baseline),
        "to": saved,
        "from_pct": percent(baseline),
        "to_pct": percent(saved),
        "file": cfg.get("file", ""),
        "adds_line": cfg["state"] == "unset",
        "key": "->".join(key),
    }


def _settle(data, entry, game_running, startup, saved, declined=False) -> Dict[str, Any]:
    """Nothing to offer: move the baseline on while the game is closed."""
    if not game_running:
        value = startup if startup is not None else saved
        if entry.get("baseline") != value:
            entry["baseline"] = value
            entry["taken"] = time.time()
            _save(data)
    return {"state": "declined" if declined else "quiet", "value": saved}


def remember_launch(account: str, folder: Path, result) -> Dict[str, Any]:
    """Called just before a launch: fix the baseline this session starts from."""
    return check(account, folder, result, game_running=False)


def decline(account: str, key: str) -> None:
    pair = [part for part in str(key).split("->")]
    if len(pair) != 2 or not all(pair):
        raise ValueError("unknown brightness change")
    with _lock:
        data = _load()
        entry = _account(data, account)
        if pair not in entry["declined"]:
            entry["declined"] = (entry["declined"] + [pair])[-_KEEP_ANSWERS:]
        _save(data)


def accepted(account: str, value: str) -> None:
    with _lock:
        data = _load()
        entry = _account(data, account)
        entry["baseline"] = value
        entry["taken"] = time.time()
        _save(data)


def write(result, value: str) -> Tuple[str, Any, str]:
    """The config change for ``value``: ``(relative_file, config, new_text)``."""
    from . import cfgscan

    cfg = config_value(result)
    if cfg["state"] == "set":
        target, text = cfgscan.write_setting(result, GAMMA, value, cfg["file"], cfg["line"])
    elif cfg["state"] == "unset":
        target, text = cfgscan.append_setting(result, GAMMA, value, cfg["file"] or None)
    else:
        raise ValueError("brightness is not set by a startup config")
    config = next(c for c in result.files.values() if c.relative == target)
    return target, config, text


def offers(account: str) -> List[List[str]]:
    """Declined changes for an account (for tests and support)."""
    return list(_load().get(str(account), {}).get("declined", []))


# -- telling the desktop window ---------------------------------------------

_LISTENERS: List = []


def add_listener(fn) -> None:
    _LISTENERS.append(fn)


def notify(what: str) -> None:
    """``"answered"`` once the player picked Save or Keep old, anywhere."""
    for fn in list(_LISTENERS):
        try:
            fn(what)
        except Exception:
            pass


# -- noticing CS2 losing focus ----------------------------------------------

GAME_EXE = "cs2.exe"


def foreground_exe() -> str:
    """The program owning the window in front, lower case; "" if unknown.

    Three cheap Win32 calls, no process list.
    """
    if not hasattr(__import__("ctypes"), "WinDLL"):
        return ""
    import ctypes
    from ctypes import wintypes

    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        user32.GetForegroundWindow.restype = wintypes.HWND
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return ""
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        kernel32.OpenProcess.restype = wintypes.HANDLE
        handle = kernel32.OpenProcess(0x1000, False, pid.value)  # QUERY_LIMITED_INFORMATION
        if not handle:
            return ""
        try:
            size = wintypes.DWORD(1024)
            buf = ctypes.create_unicode_buffer(size.value)
            if not kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
                return ""
            return Path(buf.value).name.lower()
        finally:
            kernel32.CloseHandle(handle)
    except Exception:
        return ""


class FocusWatch:
    """Calls ``on_left`` when CS2 stops being the window in front, ``on_back``
    when it is in front again. Reads the foreground window twice a second;
    it never touches the game."""

    def __init__(self, on_left, on_back, interval: float = 0.5, probe=foreground_exe) -> None:
        self.on_left, self.on_back = on_left, on_back
        self.interval, self.probe = interval, probe
        self._stop = threading.Event()
        self._front = False

    def tick(self) -> None:
        front = self.probe() == GAME_EXE
        if front == self._front:
            return
        self._front = front
        try:
            (self.on_back if front else self.on_left)()
        except Exception:
            pass

    def _run(self) -> None:
        while not self._stop.wait(self.interval):
            self.tick()

    def start(self) -> None:
        threading.Thread(target=self._run, daemon=True, name="cs2cfg-brightness-focus").start()

    def stop(self) -> None:
        self._stop.set()
