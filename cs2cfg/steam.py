"""Steam integration: finding the install, the user, and patching its files.

The important rule in this module is that ``localconfig.vdf`` is Steam's file,
not ours. It holds friends state, per-app settings and a lot else besides, so
we never parse and re-emit it. We locate one line and rewrite that line,
leaving every other byte exactly as Steam wrote it.
"""

from __future__ import annotations

import re
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import vdf
from .backup import BackupSession

APP_ID = "730"
STEAM_ID64_BASE = 76561197960265728

LAUNCH_PATH = ["UserLocalConfigStore", "Software", "Valve", "Steam", "apps", APP_ID]


class SteamError(RuntimeError):
    """Steam could not be located, or one of its files could not be changed safely."""


@dataclass
class SteamUser:
    account_id: str
    path: Path
    persona: Optional[str] = None
    most_recent: bool = False

    @property
    def steam_id64(self) -> int:
        return STEAM_ID64_BASE + int(self.account_id)

    @property
    def avatar(self) -> Optional[Path]:
        """The picture Steam has cached for this account, if it has one.

        Steam writes it to ``config/avatarcache/<steamid64>.png`` when the
        account signs in, so it is there for anyone who has actually used this
        machine -- and absent for an account that has only ever been listed.
        Read-only: the cache is Steam's, and a missing file means no picture
        rather than one to go and fetch.
        """
        root = self.path.parent.parent          # userdata/<id> -> the install
        found = root / "config" / "avatarcache" / f"{self.steam_id64}.png"
        return found if found.is_file() else None

    @property
    def localconfig(self) -> Path:
        return self.path / "config" / "localconfig.vdf"

    @property
    def video_cfg(self) -> Path:
        return self.path / APP_ID / "local" / "cfg" / "cs2_video.txt"

    @property
    def has_cs2(self) -> bool:
        return (self.path / APP_ID).is_dir()

    @property
    def label(self) -> str:
        name = self.persona or "unknown account"
        flag = "  (last signed in)" if self.most_recent else ""
        return f"{name} [{self.account_id}]{flag}"


# ---------------------------------------------------------------------------
# Discovery
# ---------------------------------------------------------------------------

def _steam_root_candidates() -> List[Path]:
    """Every folder that might be a Steam install, best guess first, no repeats.

    After a Windows reset the registry can name a fresh, empty Steam on C:
    while the player's real install (and their CS2 settings) sits on another
    drive. So this lists the registry's answers and the usual places on every
    drive, and :func:`find_steam_root` picks the one that has CS2 data.
    """
    found: List[Path] = []

    def add(path: Path) -> None:
        try:
            if path.is_dir() and not any(path.resolve() == f.resolve() for f in found):
                found.append(path)
        except OSError:
            pass

    try:
        import winreg

        for hive, key in (
            (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam"),
        ):
            try:
                with winreg.OpenKey(hive, key) as handle:
                    for value_name in ("SteamPath", "InstallPath"):
                        try:
                            raw, _ = winreg.QueryValueEx(handle, value_name)
                        except FileNotFoundError:
                            continue
                        add(Path(str(raw)))
            except OSError:
                continue
    except ImportError:
        pass  # not Windows

    import os
    import string

    drives = [f"{d}:\\" for d in string.ascii_uppercase if os.path.exists(f"{d}:\\")] if os.name == "nt" else []
    for drive in drives:
        for rel in (r"Program Files (x86)\Steam", r"Program Files\Steam", "Steam"):
            add(Path(drive) / rel)
    add(Path.home() / ".steam" / "steam")
    return found


def _cs2_score(root: Path) -> int:
    """2 if some account here has a cs2_video.txt, 1 if any has CS2 data, else 0."""
    userdata = root / "userdata"
    best = 0
    try:
        for entry in userdata.iterdir():
            if (entry / APP_ID / "local" / "cfg" / "cs2_video.txt").is_file():
                return 2
            if (entry / APP_ID).is_dir():
                best = 1
    except OSError:
        pass
    return best


def find_steam_root() -> Path:
    """Locate the Steam installation that holds the player's CS2 data."""
    candidates = _steam_root_candidates()
    if not candidates:
        raise SteamError("Steam installation not found. Pass --steam-root to point at it.")
    # The registry's answer comes first and is the Steam that last ran (Steam
    # rewrites SteamPath at start). Keep it whenever it holds CS2 data, so launch
    # options land in the Steam that will read them; only a Steam with no CS2
    # account at all gives way to an install elsewhere that has one.
    scored = [(min(_cs2_score(root), 1), -i, root) for i, root in enumerate(candidates)]
    return max(scored)[2]


def other_video_cfgs(user: "SteamUser") -> List[Path]:
    """This account's cs2_video.txt in any other Steam install, newest first."""
    out = []
    for root in _steam_root_candidates():
        path = root / "userdata" / user.account_id / APP_ID / "local" / "cfg" / "cs2_video.txt"
        try:
            if path.is_file() and path.resolve() != user.video_cfg.resolve():
                out.append(path)
        except OSError:
            continue
    return sorted(out, key=lambda q: q.stat().st_mtime, reverse=True)


def ensure_video_cfg(user: "SteamUser") -> Optional[str]:
    """Make sure cs2_video.txt exists; returns what was done, or None if it was there.

    A fresh Steam (or a fresh PC) has no file until CS2 quits cleanly once.
    Rather than refuse to launch, copy this account's file from another Steam
    install if there is one, otherwise start a minimal file: CS2 fills every
    missing key with its own default and writes the full file when it exits.
    """
    path = user.video_cfg
    if path.exists():
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    for source in other_video_cfgs(user):
        try:
            path.write_bytes(source.read_bytes())
            return f"copied from {source}"
        except OSError:
            continue
    path.write_text('"video.cfg"\n{\n}\n', encoding="utf-8")
    return "created"


def find_libraries(steam_root: Path) -> List[Path]:
    """Every Steam library folder, including the install itself."""
    libraries = [steam_root]
    manifest = steam_root / "steamapps" / "libraryfolders.vdf"
    if not manifest.exists():
        return libraries

    try:
        data = vdf.parse(manifest.read_text(encoding="utf-8", errors="replace"))
    except vdf.VdfError:
        return libraries

    root = next(iter(data.values()), {})
    if not isinstance(root, dict):
        return libraries

    for entry in root.values():
        path_value = entry.get("path") if isinstance(entry, dict) else entry
        if isinstance(path_value, str):
            candidate = Path(path_value)
            if candidate.exists() and candidate not in libraries:
                libraries.append(candidate)
    return libraries


def find_cs2_install(steam_root: Path) -> Optional[Path]:
    """Path to the Counter-Strike install directory, if the game is installed."""
    for library in find_libraries(steam_root):
        manifest = library / "steamapps" / f"appmanifest_{APP_ID}.acf"
        if not manifest.exists():
            continue
        try:
            data = vdf.parse(manifest.read_text(encoding="utf-8", errors="replace"))
        except vdf.VdfError:
            continue
        state = next(iter(data.values()), {})
        install_dir = state.get("installdir") if isinstance(state, dict) else None
        if install_dir:
            candidate = library / "steamapps" / "common" / install_dir
            if candidate.exists():
                return candidate
    return None


def cfg_dir(cs2_install: Path) -> Path:
    """The game's cfg folder, where exec'd configs have to live."""
    return cs2_install / "game" / "csgo" / "cfg"


def _personas(steam_root: Path) -> Dict[str, Dict[str, str]]:
    login = steam_root / "config" / "loginusers.vdf"
    if not login.exists():
        return {}
    try:
        data = vdf.parse(login.read_text(encoding="utf-8", errors="replace"))
    except vdf.VdfError:
        return {}

    users = next(iter(data.values()), {})
    out: Dict[str, Dict[str, str]] = {}
    if isinstance(users, dict):
        for steam_id64, info in users.items():
            if not isinstance(info, dict) or not steam_id64.isdigit():
                continue
            account_id = str(int(steam_id64) - STEAM_ID64_BASE)
            out[account_id] = {
                "persona": info.get("PersonaName") or info.get("AccountName") or "",
                "most_recent": info.get("MostRecent", "0"),
                "timestamp": info.get("Timestamp", "0"),
            }
    return out


def list_users(steam_root: Path, cs2_only: bool = True) -> List[SteamUser]:
    """Steam accounts on this machine, most recently used first."""
    userdata = steam_root / "userdata"
    if not userdata.exists():
        raise SteamError(f"no userdata folder under {steam_root}; has Steam ever signed in here?")

    personas = _personas(steam_root)
    users: List[SteamUser] = []
    for entry in userdata.iterdir():
        if not entry.is_dir() or not entry.name.isdigit():
            continue
        info = personas.get(entry.name, {})
        user = SteamUser(
            account_id=entry.name,
            path=entry,
            persona=info.get("persona") or None,
            most_recent=info.get("most_recent") == "1",
        )
        if cs2_only and not user.has_cs2:
            continue
        users.append(user)

    def rank(user: SteamUser) -> tuple:
        info = personas.get(user.account_id, {})
        try:
            stamp = int(info.get("timestamp", "0"))
        except ValueError:
            stamp = 0
        mtime = user.localconfig.stat().st_mtime if user.localconfig.exists() else 0
        return (user.most_recent, stamp, mtime)

    return sorted(users, key=rank, reverse=True)


# ---------------------------------------------------------------------------
# Steam process
# ---------------------------------------------------------------------------

def steam_running() -> bool:
    """True if steam.exe is up.

    Steam holds localconfig.vdf in memory and rewrites it on exit, so any edit
    made while it is running will be silently reverted.
    """
    try:
        result = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq steam.exe", "/NH"],
            capture_output=True,
            text=True,
            timeout=15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return "steam.exe" in result.stdout.lower()


def cs2_running() -> bool:
    """True if cs2.exe is up.

    The same trap as :func:`steam_running`, for a different file. CS2 holds its
    video settings in memory and writes cs2_video.txt out when it exits, from
    what it has rather than from what is on disk. So a change written while the
    game is running is not merely ignored -- it is overwritten on quit, and the
    setting comes back looking as though the tool never applied it. V-Sync is
    the one people notice, because a frame of extra latency is felt.
    """
    try:
        result = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq cs2.exe", "/NH"],
            capture_output=True,
            text=True,
            timeout=15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return "cs2.exe" in result.stdout.lower()


_RUNNING_SEEN: Tuple[float, bool] = (0.0, False)
_RUNNING_LOCK = threading.Lock()


def cs2_running_recent(max_age: float = 4.0) -> bool:
    """:func:`cs2_running`, but reusing an answer younger than ``max_age``.

    The real check spawns tasklist. That is fine for the once-per-operation
    guard it was written for and far too expensive for the status poll, which
    runs every second -- so callers who only want a rough "is the game up"
    ask here instead.
    """
    global _RUNNING_SEEN
    now = time.time()
    with _RUNNING_LOCK:
        when, answer = _RUNNING_SEEN
        if now - when < max_age:
            return answer
    fresh = cs2_running()
    with _RUNNING_LOCK:
        _RUNNING_SEEN = (time.time(), fresh)
    return fresh


# ---------------------------------------------------------------------------
# Launch options
# ---------------------------------------------------------------------------

def _escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def read_launch_options(user: SteamUser) -> str:
    """Current launch options for CS2, or an empty string if none are set."""
    if not user.localconfig.exists():
        return ""
    text = user.localconfig.read_text(encoding="utf-8", errors="replace")
    value = vdf.read_value(text, LAUNCH_PATH, "LaunchOptions")
    return value or ""


def write_launch_options(
    user: SteamUser,
    value: str,
    session: Optional[BackupSession] = None,
    force: bool = False,
) -> str:
    """Rewrite exactly one line of localconfig.vdf.

    Returns a short description of what was done. Raises if Steam is running,
    unless ``force`` is set, because Steam would overwrite the change on exit.
    """
    if steam_running() and not force:
        raise SteamError(
            "Steam is running. It keeps localconfig.vdf in memory and rewrites it when it exits, "
            "so it would discard this change. Close Steam completely and try again."
        )

    path = user.localconfig
    if not path.exists():
        raise SteamError(f"localconfig.vdf not found for account {user.account_id}: {path}")

    if session is not None:
        session.add(path)

    text = path.read_text(encoding="utf-8", errors="replace")
    before = vdf.read_value(text, LAUNCH_PATH, "LaunchOptions") or ""
    lines = text.splitlines(keepends=True)
    location = vdf.find_key_line(text, LAUNCH_PATH, "LaunchOptions")
    escaped = _escape(value)

    key_line = location["key_line"]
    if key_line is not None:
        original = lines[key_line - 1]
        indent = re.match(r"[\t ]*", original).group(0)
        ending = "\r\n" if original.endswith("\r\n") else "\n" if original.endswith("\n") else ""
        lines[key_line - 1] = f'{indent}"LaunchOptions"\t\t"{escaped}"{ending}'
        action = f"replaced line {key_line}"
    elif location["block_open_line"] is not None:
        open_line = location["block_open_line"]
        indent = "\t" * int(location["block_indent"] or 7)
        ending = "\r\n" if lines[open_line - 1].endswith("\r\n") else "\n"
        lines.insert(open_line, f'{indent}"LaunchOptions"\t\t"{escaped}"{ending}')
        action = f"inserted after line {open_line}"
    else:
        raise SteamError(
            f"could not find the app {APP_ID} block in {path}. "
            "Launch CS2 from Steam once so it creates the entry, then re-run."
        )

    path.write_text("".join(lines), encoding="utf-8")
    # Steam's launch options go back to the player's own when the app is not
    # running; see cs2cfg/pcstate.py.
    from . import pcstate

    pcstate.note("launch_options", str(user.path), before, value)
    return action


# ---------------------------------------------------------------------------
# Video config
# ---------------------------------------------------------------------------

def read_video_cfg(user: SteamUser) -> Dict[str, str]:
    """The contents of cs2_video.txt as a flat dict."""
    path = user.video_cfg
    if not path.exists():
        return {}
    try:
        data = vdf.parse(path.read_text(encoding="utf-8", errors="replace"))
    except vdf.VdfError:
        return {}
    root = next(iter(data.values()), {})
    return {k: v for k, v in root.items() if isinstance(v, str)} if isinstance(root, dict) else {}


def write_video_cfg(
    user: SteamUser,
    changes: Dict[str, int],
    session: Optional[BackupSession] = None,
    force: bool = False,
) -> Dict[str, tuple]:
    """Apply ``changes`` to cs2_video.txt, leaving every other key alone.

    Returns ``{key: (before, after)}`` for the keys that actually moved.

    Refused while CS2 is running, because the game rewrites this whole file
    from memory when it quits. Writing underneath it does not fail -- the file
    changes, the settings apply, and then the game quietly puts every one of
    them back. That is indistinguishable from the tool having done nothing,
    and it is why people report V-Sync switching itself back on. ``force``
    exists for a caller that has already made the trade knowingly.
    """
    path = user.video_cfg
    if not force and cs2_running():
        raise SteamError(
            "CS2 is running. It rewrites cs2_video.txt from memory when it quits, so "
            "every picture setting written now would be silently put back -- V-Sync "
            "included. Close the game and apply again."
        )

    if not path.exists():
        try:
            ensure_video_cfg(user)
        except OSError as exc:
            raise SteamError(f"cs2_video.txt is missing at {path} and could not be created: {exc}") from exc

    if session is not None:
        session.add(path)

    text = path.read_text(encoding="utf-8", errors="replace")
    document = vdf.parse(text)
    root_key = next(iter(document), "video.cfg")
    root = document[root_key]
    if not isinstance(root, dict):
        raise SteamError(f"{path} has an unexpected shape; refusing to write to it.")

    diff: Dict[str, tuple] = {}
    for key, value in changes.items():
        before = root.get(key)
        after = str(value)
        if before != after:
            diff[key] = (before, after)
        root[key] = after

    body = vdf.dumps({root_key: root})
    path.write_text(body + "\n", encoding="utf-8")
    # Only the window-mode keys count as a PC setting the app borrows; every
    # other picture setting is the player's game config and stays.
    from . import pcstate

    for key, (was, now) in diff.items():
        if key in pcstate.WINDOW_KEYS:
            pcstate.note("window_mode", f"{user.path}|{key}", was, now)
    return diff
