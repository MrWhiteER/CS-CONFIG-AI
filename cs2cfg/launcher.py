"""Seamless launcher: fix alt-tab, then start the game through Steam.

The problem this exists for
---------------------------

Exclusive fullscreen means the game owns the display mode. Alt-tabbing forces
Windows to hand the mode back to the desktop and then take it again on return,
and on a high-refresh panel — especially with G-Sync or FreeSync, HDR, or a
second monitor in the mix — that renegotiation is what you experience as the
screen going black for several seconds. CS2 makes it worse by default:
``fullscreen_min_on_focus_loss`` minimises the game outright when it loses
focus, so coming back is a full restore rather than a raise.

Borderless windowed removes the cause rather than shortening the symptom. A
window never owns the display mode, so there is no renegotiation and alt-tab is
instant. The catch is that a 1550x1440 borderless window on a 2560x1440 desktop
is a small window in the corner unless something stretches it.

Stretching is done by switching the *desktop* to the narrow mode and letting
the graphics driver scale it across the panel. The game then runs borderless
at exactly the desktop size: full screen, stretched, and never renegotiating
the display mode when you alt-tab. The desktop is put back when you quit.

There was previously a second mode that resized only the game window, leaving
the desktop native. It relied on CS2 keeping its swapchain at the old size so
the present would scale it up, which is how the CS:GO-era window-stretch tools
worked. CS2 rebuilds the swapchain instead, so the picture came out 16:9 rather
than stretched. The mode is removed rather than left as a choice that does not
do what its name says.
"""

from __future__ import annotations

import os
import shlex
import subprocess
import sys
import threading
import time
import urllib.parse
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from . import steam, telemetry, window
from .backup import BackupSession

APP_ID = "730"
STEAM_RUN_URL = f"steam://rungameid/{APP_ID}"
GAME_PROCESS = "cs2.exe"

# Settings the launcher overrides so CS2 cooperates with borderless. These are
# normally on the preserve list, because they are the player's choice; the
# launcher is the one operation whose entire purpose is to change them.
SEAMLESS_VIDEO = {
    "setting.fullscreen": 0,
    "setting.nowindowborder": 1,
    "setting.fullscreen_min_on_focus_loss": 0,
}

# Exclusive fullscreen, for the mode that says so on the label. Written
# explicitly rather than left alone: after a borderless session the config is
# windowed, and a button marked "Fullscreen" has to actually produce that.
EXCLUSIVE_VIDEO = {
    "setting.fullscreen": 1,
    "setting.nowindowborder": 0,
}

def current_mode(user) -> str:
    """Which of our two modes CS2 is set to right now, or "" if it cannot tell.

    Read-only, and the honest answer to "what should the launcher start on for
    somebody who has never used it": whatever they were already playing in.
    Guessing wrong is not harmless here -- it is the setting that decides
    whether their next launch changes their display mode.

    CS2 has three states to our two. Plain windowed is grouped with borderless
    because the distinction we are drawing is whether the game owns the display
    mode, and a plain window does not.
    """
    from . import steam

    try:
        cfg = steam.read_video_cfg(user)
    except Exception:
        return ""
    if not cfg:
        return ""
    seen = cfg.get("setting.fullscreen")
    if seen is None:
        return ""
    return "fullscreen" if str(seen).strip() == "1" else "borderless"


EXCLUSIVE_REASONS = {
    "setting.fullscreen": "exclusive fullscreen, the standard way CS2 runs",
    "setting.nowindowborder": "not borderless; the game owns the display mode",
}

SEAMLESS_REASONS = {
    "setting.fullscreen": "windowed instead of exclusive, so alt-tab never renegotiates the display mode",
    "setting.nowindowborder": "no title bar or frame, so the window can sit flush over the whole screen",
    "setting.fullscreen_min_on_focus_loss": "stop CS2 minimising itself the moment it loses focus",
    "setting.monitor_index": "pin the game to the primary display so it cannot open on the wrong screen",
}


class LaunchError(RuntimeError):
    """The game could not be launched or prepared."""


@dataclass
class LaunchPlan:
    width: int
    height: int
    refresh: int
    stretch_mode: str
    video_changes: Dict[str, Tuple[Optional[str], str]] = field(default_factory=dict)
    mode_before: Optional[Tuple[int, int, int]] = None


def prepare_video(
    user: steam.SteamUser,
    session: Optional[BackupSession] = None,
    dry_run: bool = False,
    pin_primary: bool = True,
) -> Dict[str, Tuple[Optional[str], str]]:
    """Switch CS2 itself to borderless windowed.

    Must happen before the game starts: CS2 holds its video config in memory
    and rewrites it on exit, so editing it while the game runs achieves
    nothing.

    ``pin_primary`` also points CS2 at the primary display. On a multi-monitor
    desktop the game will otherwise sometimes open on whichever screen it used
    last, and a borderless window on the wrong monitor is worse than useless.
    """
    wanted = dict(SEAMLESS_VIDEO)
    if pin_primary:
        try:
            wanted["setting.monitor_index"] = window.game_monitor_index()
        except OSError:
            pass

    current = steam.read_video_cfg(user)
    diff = {
        key: (current.get(key), str(value))
        for key, value in wanted.items()
        if current.get(key) != str(value)
    }
    if diff and not dry_run:
        steam.write_video_cfg(user, wanted, session)
    return diff


CONFLICTING_FLAGS = ("-fullscreen", "-full", "-sw")


def ensure_windowed_launch_options(
    user: steam.SteamUser,
    session: Optional[BackupSession] = None,
    report: Optional[Callable[[str, str], None]] = None,
) -> bool:
    """Strip anything forcing fullscreen out of the Steam launch options.

    A launch option outranks the video config, so a leftover ``-fullscreen``
    quietly undoes every windowed setting written here and hands back the
    alt-tab blackout. Returns True if the options are (now) safe.
    """
    say = report or (lambda message, tag="": None)
    current = steam.read_launch_options(user)
    tokens = current.split()
    offenders = [t for t in tokens if t.lower() in CONFLICTING_FLAGS]
    if not offenders:
        return True

    if steam.steam_running():
        say(f"  launch options contain {' '.join(offenders)}, which forces fullscreen", "bad")
        say("  Steam is open, so this cannot be fixed now. Close Steam and re-run,", "dim")
        say("  or the game will start fullscreen no matter what is set here.", "dim")
        return False

    from .kb import KnowledgeBase
    from .profile import plan_launch_options

    machine_stub = None
    try:
        from .hardware import detect

        machine_stub = detect()
    except Exception:  # detection is only needed for the -high rule
        pass

    plan = plan_launch_options(current, machine_stub, KnowledgeBase(), window_mode="windowed") \
        if machine_stub is not None else None
    if plan is None:
        # Fall back to a plain removal if hardware detection failed.
        kept = [t for t in tokens if t.lower() not in CONFLICTING_FLAGS]
        if "-windowed" not in kept:
            kept.append("-windowed")
        if "-noborder" not in kept:
            kept.append("-noborder")
        new_line = " ".join(kept)
    else:
        new_line = plan.line

    steam.write_launch_options(user, new_line, session)
    say(f"  removed {' '.join(offenders)} from the Steam launch options", "good")
    say(f"      {new_line}", "dim")
    return True


SIZE_FLAGS = ("-w", "-h", "-width", "-height")
WINDOW_FLAGS = ("-fullscreen", "-full", "-sw", "-windowed", "-window", "-noborder")


def resolution_line(current: str, width: int, height: int, stretch_mode: str) -> str:
    """The launch options with CS2's size set to ``width`` x ``height``.

    Any older -w/-h (or -width/-height) and their numbers go, so there is only
    ever one size. Exclusive fullscreen also gets ``-fullscreen`` and loses the
    windowed flags; the borderless mode loses anything forcing fullscreen.
    """
    tokens = current.split()
    kept: List[str] = []
    skip = False
    for token in tokens:
        if skip:
            skip = False
            if token.isdigit():
                continue
        low = token.lower()
        if low in SIZE_FLAGS:
            skip = True
            continue
        if stretch_mode == "fullscreen" and low in WINDOW_FLAGS:
            continue
        if stretch_mode != "fullscreen" and low in CONFLICTING_FLAGS:
            continue
        kept.append(token)
    kept += ["-w", str(width), "-h", str(height)]
    if stretch_mode == "fullscreen":
        kept.append("-fullscreen")
    return " ".join(kept)


def match_launch_resolution(
    user: steam.SteamUser,
    width: int,
    height: int,
    stretch_mode: str,
    session: Optional[BackupSession] = None,
    report: Optional[Callable[[str, str], None]] = None,
) -> str:
    """Put the CS2 size into Steam's launch options.

    Written into localconfig.vdf when Steam is closed. When Steam is open it
    would undo that on exit, so the size is returned instead and handed to
    this one launch; the file gets it next time Steam is closed.
    """
    say = report or (lambda message, tag="": None)
    current = steam.read_launch_options(user)
    wanted = resolution_line(current, width, height, stretch_mode)
    if wanted == current:
        return ""
    if steam.steam_running():
        say(f"  Steam is open, so -w {width} -h {height} goes to this launch only", "dim")
        extra = f"-w {width} -h {height}"
        return extra + (" -fullscreen" if stretch_mode == "fullscreen" else "")
    try:
        steam.write_launch_options(user, wanted, session)
    except Exception as exc:
        say(f"  could not write the launch options: {exc}", "warn")
        return f"-w {width} -h {height}"
    say(f"  Steam launch options  {wanted}", "good")
    return ""


def _make_mode(width: int, height: int, refresh: int,
               report: Callable[[str, str], None]) -> None:
    """Add the CS2 size to the NVIDIA driver if Windows does not offer it."""
    from . import customres

    result = customres.ensure(width, height, refresh, window.game_device())
    if result.get("created"):
        report(f"  added {width}x{height} to the NVIDIA driver (used only while CS2 runs)", "good")
    elif not result.get("ok"):
        raise LaunchError(f"{width}x{height} could not be added: {result.get('error')}. "
                          f"Pick another resolution, or the standard fullscreen mode.")


def apply_video(
    user: steam.SteamUser,
    wanted: Dict[str, int],
    session: Optional[BackupSession] = None,
) -> Dict[str, Tuple[Optional[str], str]]:
    """Write a set of video settings, returning only what actually changed."""
    current = steam.read_video_cfg(user)
    diff = {
        key: (current.get(key), str(value))
        for key, value in wanted.items()
        if current.get(key) != str(value)
    }
    if diff:
        steam.write_video_cfg(user, wanted, session)
    return diff


def steam_is_installed() -> bool:
    try:
        steam.find_steam_root()
        return True
    except steam.SteamError:
        return False


def run_url(extra: str = "") -> str:
    """The steam:// URL that starts the game, with arguments if there are any.

    Steam takes command-line arguments after a second slash. They are added to
    the launch options rather than replacing them, which is what makes this
    usable for a one-off -- launching straight into a demo, say -- without
    disturbing the options stored against the app.
    """
    if not extra.strip():
        return STEAM_RUN_URL
    return f"{STEAM_RUN_URL}//{urllib.parse.quote(extra.strip())}"


def open_through_shell(url: str) -> None:
    """Hand a steam:// URL to Windows the way a desktop shortcut does.

    Run by explorer.exe, so Steam (if this starts it) gets the user's normal
    desktop session: not a child of this app, no inherited environment or
    hidden-window flag, never elevated. Starting steam.exe directly from the
    app is what left Steam stuck on "not logged on".
    """
    try:
        subprocess.Popen(["explorer.exe", url])
        return
    except OSError:
        pass
    try:
        os.startfile(url)  # noqa: S606 - a protocol handler, not a shell command
    except (AttributeError, OSError) as exc:
        raise LaunchError(f"could not hand {url} to Steam: {exc}") from exc


def start_steam_and_wait(limit: float = 90.0) -> bool:
    """Start Steam like a shortcut would, then wait until it has signed in.

    True once signed in (or already running). No fixed sleep: it returns the
    moment Steam is ready.
    """
    from . import quickfix

    if quickfix._steam_running():
        return True
    started = time.time()
    open_through_shell("steam://open/main")
    return quickfix._wait_until(lambda: quickfix._signed_in_since(started), limit)


def launch_via_steam(extra_args: str = "", *, require_args: bool = False) -> None:
    """Ask Steam to run CS2.

    Through Steam rather than by running the exe directly: it starts Steam if
    it is closed, applies the launch options stored against the app, and keeps
    the game properly parented to Steam for overlay and cloud sync.

    Which of Steam's two entry points depends on whether there is anything to
    pass. ``steam://rungameid`` cannot carry arguments -- Steam accepts the
    URL and drops everything after the app id, which is why launching "into" a
    demo this way started the game and then sat in the menu. ``steam.exe
    -applaunch`` is the documented way to hand a game a command line, so that
    is used whenever there is one, and the URL is kept for the plain case
    because it does not need Steam's own path.
    """
    extra = extra_args.strip()
    if extra:
        # -applaunch only forwards to a running Steam. If Steam is closed,
        # start it the shortcut way first so steam.exe never boots as our child.
        start_steam_and_wait()
        exe = steam_exe()
        if exe is not None:
            try:
                subprocess.Popen(
                    [str(exe), "-applaunch", APP_ID] + shlex.split(extra),
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
                return
            except (OSError, ValueError):
                # Fall through to the URL: starting without the demo beats not
                # starting at all.
                pass

    if extra and require_args:
        raise LaunchError("Steam could not start the requested practice map")
    open_through_shell(run_url(""))


def game_started_at() -> Optional[float]:
    """When the running CS2 session started, as a unix time. None if it is
    not running, or if the answer cannot be had.

    Needed because a config only takes effect in a session that read it at
    startup. Writing a bind while the game is already up leaves a file that
    is correct, a key that does nothing, and no way to tell the two apart
    without this.
    """
    if sys.platform != "win32":
        return None
    try:
        done = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command",
             "(Get-Process cs2 -ErrorAction SilentlyContinue |"
             " Select-Object -First 1).StartTime.ToUniversalTime()"
             ".ToString('o')"],
            capture_output=True, text=True, timeout=20,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return None

    stamp = (done.stdout or "").strip()
    if not stamp:
        return None
    try:
        from datetime import datetime

        return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()
    except (ValueError, OverflowError):
        return None


def steam_exe() -> Optional["Path"]:
    """Steam's own executable, or None if it cannot be found."""
    from pathlib import Path

    try:
        root = steam.find_steam_root()
    except steam.SteamError:
        return None
    found = Path(root) / "steam.exe"
    return found if found.is_file() else None


def wait_for_window(
    timeout: float = 180.0,
    interval: float = 1.0,
    on_tick: Optional[Callable[[float], None]] = None,
) -> Optional[window.WindowInfo]:
    """Poll until the game window appears, or give up."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        found = window.find_game_window(GAME_PROCESS)
        # A freshly created window is often still 0x0 or a tiny splash; wait
        # for something plausibly the render target.
        if found is not None and found.size[0] > 200 and found.size[1] > 200:
            return found
        if on_tick:
            on_tick(deadline - time.monotonic())
        time.sleep(interval)
    return None


def wait_for_exit(
    interval: float = 1.0,
    on_tick: Optional[Callable[[], None]] = None,
    should_stop: Optional[Callable[[], bool]] = None,
) -> bool:
    """Block until the game window is gone. Returns True if it actually exited.

    Requires two consecutive misses, because CS2 briefly destroys and recreates
    its window during some resolution and device changes. At a one second
    interval that costs at most two seconds of lag before the desktop is
    restored; it used to be three, which felt like the tool had hung.
    """
    misses = 0
    while misses < 2:
        if should_stop and should_stop():
            return False
        if window.find_game_window(GAME_PROCESS) is None:
            misses += 1
        else:
            misses = 0
            if on_tick:
                on_tick()
        time.sleep(interval)
    return True


def _make_it_fill(report: Callable[[str, str], None]) -> Optional[Tuple[int, int]]:
    """Set the display to stretch a narrow mode rather than letterbox it.

    Returns ``(display_id, previous)`` when something was changed, so the
    caller can put it back on the way out, and ``None`` when there was nothing
    to do -- which is the common case, because a display already set to
    full-screen is left completely alone.

    Never fatal. A machine with an AMD or Intel GPU has no NVAPI to call and a
    stretched launch there is still perfectly good; it just cannot be checked
    from here, so it says so once and gets out of the way.
    """
    try:
        from . import scaling
    except Exception:                       # pragma: no cover - import guard
        return None

    try:
        result = scaling.ensure_fill(apply=True)
    except Exception as exc:                # never let this stop a launch
        report(f"  could not check display scaling: {exc}", "dim")
        return None

    if result.get("already"):
        return None
    if not result.get("ok"):
        report(f"  {result.get('error', 'display scaling could not be read')}", "dim")
        report("  if the picture has black bars down the sides, set NVIDIA Control Panel"
               " -> Adjust desktop size and position -> Full-screen", "dim")
        return None
    if not result.get("changed"):
        return None

    report(f"  scaling {result.get('was', 'letterboxed')} -> full-screen "
           f"(no black bars down the sides)", "good")
    return result["display_id"], result["previous"]


# How long this waits, in total, for everything asked to come up with the
# game. Generous, because a companion still starting when the window is
# given up on is not a reason to stop the launch -- it just starts the game
# anyway and says so.
COMPANION_WAIT = 15.0


def _bring_up_companions(
    companions_before: Optional[List[Dict[str, Any]]],
    start_crosshairx: bool,
    report: Callable[[str, str], None],
    should_stop: Optional[Callable[[], bool]] = None,
) -> None:
    """Start whatever the player wants up before the game, and wait for each
    to actually be running -- not merely asked to start -- before this
    returns.

    Starting Crosshair X after the game used to mean both raced for a window
    at the same time, which is what this replaces: everything here starts
    first, and CS2 is not launched until each one answers or this gives up
    on it. Never fatal and never indefinite -- a companion that will not
    start, or is simply slow, costs this wait and nothing else.
    """
    from . import companions as companions_mod

    pending: List[Tuple[str, Callable[[], bool]]] = []
    required: set = set()       # waited for with no time limit
    ac_checks: Dict[str, Any] = {}  # FACEIT AC readiness, for the status line
    wait = COMPANION_WAIT

    if start_crosshairx:
        from . import crosshairx

        if crosshairx.running():
            report(f"  {crosshairx.APP_NAME} is already running", "dim")
        else:
            result = crosshairx.start()
            if result.get("ok"):
                report(f"  starting {crosshairx.APP_NAME}...", "")
                pending.append((crosshairx.APP_NAME, crosshairx.running))
            else:
                report(f"  could not start {crosshairx.APP_NAME}: "
                      f"{result.get('error', 'unknown error')}", "warn")

    for entry in (companions_before or []):
        if entry.get("url"):
            from . import apps
            result = apps.open_url(entry["url"])
            report(result.get("detail") or result.get("error", "Could not open app URL"),
                   "dim" if result.get("ok") else "warn")
            continue
        exe_name = Path(entry.get("exe") or "").name
        if not exe_name:
            continue
        kind = entry.get("integration")
        if kind == "faceit-ac":
            # FACEIT refuses a game that started before its anti-cheat was
            # *ready* -- not merely started: the tray program appears at once,
            # the service it needs a few seconds later. So readiness, not the
            # process, is what CS2 waits on, even when it was already open.
            from .faceit_apps import AcReadiness

            ready = AcReadiness()
            if ready.up_now():
                report(f"  {entry['name']} is already running and ready", "dim")
                continue
            ready.started_here = True
            ac_checks[entry["name"]] = ready
            required.add(entry["name"])
            if companions_mod.running(exe_name):
                report(f"  waiting for {entry['name']} to finish starting...", "")
                pending.append((entry["name"], ready))
                continue
            result = companions_mod.start(entry)
            if result.get("ok"):
                report(f"  starting {entry['name']}...", "")
                pending.append((entry["name"], ready))
                if result.get("elevated"):
                    report(f"  {entry['name']} needs administrator rights: "
                           "accept the Windows prompt", "")
            else:
                required.discard(entry["name"])
                report(f"  could not start {entry['name']}: "
                      f"{result.get('error', 'unknown error')}", "warn")
            continue
        if kind in ("discord", "teamspeak"):
            from . import apps
            is_running = lambda k=kind: apps.running(k)
        else:
            is_running = lambda n=exe_name: companions_mod.running(n)
        if is_running():
            report(f"  {entry['name']} is already running", "dim")
            continue
        result = companions_mod.start(entry)
        if result.get("ok") and not result.get("already"):
            report(f"  starting {entry['name']}...", "")
            pending.append((entry["name"], is_running))
            if result.get("elevated"):
                report(f"  {entry['name']} needs administrator rights: "
                       "accept the Windows prompt", "")
        elif not result.get("ok"):
            report(f"  could not start {entry['name']}: "
                  f"{result.get('error', 'unknown error')}", "warn")

    if not pending:
        return

    # FACEIT AC has no time limit: a CS2 started before the anti-cheat is
    # ready is a CS2 FACEIT makes you restart, so starting it "anyway" is never
    # the better outcome. The wait ends when it is ready or when the player
    # presses Stop. Everything else keeps the ordinary limit.
    started = time.monotonic()
    deadline = started + wait
    still = {name for name, _ in pending}
    told = 0
    while still:
        if should_stop and should_stop():
            return
        for name, is_up in pending:
            if name in still and is_up():
                still.discard(name)
                report(f"  {name} is up", "good")
        if not still:
            break
        now = time.monotonic()
        blocking = still & required
        if now >= deadline and not blocking:
            break
        waited = int(now - started)
        if blocking and waited >= told + 10:
            told = waited
            for name in sorted(blocking):
                why = getattr(ac_checks.get(name), "last", "") or "not ready yet"
                report(f"  waiting for {name}: {why} ({waited}s) -- "
                       "CS2 starts as soon as it is ready", "")
        time.sleep(0.5)
    for name in still - required:
        report(f"  {name} did not answer in time — starting CS2 anyway", "warn")


def play(
    user: steam.SteamUser,
    width: int,
    height: int,
    refresh: int = 0,
    stretch_mode: str = "borderless",
    patch_video: bool = True,
    wait: bool = True,
    extra_args: str = "",
    session: Optional[BackupSession] = None,
    say: Optional[Callable[[str, str], None]] = None,
    should_stop: Optional[Callable[[], bool]] = None,
    phase: Optional[Callable[[str], None]] = None,
    companions_before: Optional[List[Dict[str, Any]]] = None,
    start_crosshairx: bool = False,
) -> int:
    """The whole sequence: prepare, switch mode, bring up companions, launch,
    fit, restore.

    Returns a process-style exit code.
    """
    report = say or (lambda message, tag="": None)
    mark = phase or (lambda name: None)
    mark("preparing")

    # By process, not by window. A window appears half a minute after the
    # process does, and in that gap this guard used to pass -- so pressing Play
    # twice while the game was starting started it twice. The process is the
    # authority on whether the game is up; the window check stays behind it for
    # the case where tasklist cannot be run at all.
    if steam.cs2_running() or window.find_game_window(GAME_PROCESS) is not None:
        raise LaunchError("CS2 is already running. Close it first, or use `cs2cfg stretch` on the running window.")

    if not steam_is_installed():
        raise LaunchError("Steam could not be located, so the game cannot be launched through it.")

    # 1. Put CS2 into the display mode this launch actually asked for, before
    #    it starts: CS2 holds its video config in memory and rewrites it on
    #    exit, so editing it once the game is up achieves nothing.
    if patch_video:
        if stretch_mode == "fullscreen":
            diff = apply_video(user, EXCLUSIVE_VIDEO, session)
            for key, (before, after) in diff.items():
                report(f"  {key.replace('setting.', ''):<32} {before} -> {after}", "good")
                report(f"      {EXCLUSIVE_REASONS.get(key, '')}", "dim")
            if not diff:
                report("  CS2 is already set to exclusive fullscreen", "dim")
            if len(getattr(user, "_displays", ()) or ()) != 1:
                report("  note: exclusive fullscreen owns the display mode, so alt-tab has to", "warn")
                report("  renegotiate it. That is the black screen, and it is worst with more", "dim")
                report("  than one monitor. The windowed-fullscreen mode avoids it.", "dim")
        else:
            diff = prepare_video(user, session)
            if diff:
                for key, (before, after) in diff.items():
                    report(f"  {key.replace('setting.', ''):<32} {before} -> {after}", "good")
                    report(f"      {SEAMLESS_REASONS.get(key, '')}", "dim")
            else:
                report("  CS2 is already set to borderless windowed", "dim")

            # The video config is only half of it. A -fullscreen in the launch
            # options outranks everything above, so check that too.
            ensure_windowed_launch_options(user, session, report)

    # The CS2 size goes into Steam's launch options too, so the game opens at
    # it however it was started. Exclusive fullscreen sets the mode itself, so
    # a size Windows does not offer has to be added before the game asks.
    size_args = ""
    if width and height:
        size_args = match_launch_resolution(user, width, height, stretch_mode, session, report)
        if stretch_mode == "fullscreen":
            try:
                window.set_mode(width, height, refresh, test_only=True)
            except window.WindowError:
                _make_mode(width, height, refresh, report)

    # 2. Only the borderless mode touches the display. Exclusive fullscreen
    #    takes the mode itself, so switching the desktop first would just be
    #    undone by the game.
    mode_before: Optional[Tuple[int, int, int]] = None
    scaling_before: Optional[Tuple[int, int]] = None
    if stretch_mode == "borderless":
        mark("switching")
        # Before the mode switch, not after. The narrow mode is only stretched
        # if the driver scales it out to the panel; left on "aspect ratio" the
        # desktop shrinks into the middle of the screen with a black bar down
        # each side, which looks like the stretch simply failed. Doing it first
        # means the mode lands on a display already set to fill.
        scaling_before = _make_it_fill(report)
        mode_before = window.current_mode()
        if (mode_before[0], mode_before[1]) == (width, height):
            report(f"  desktop is already {width}x{height}", "dim")
            mode_before = None
        else:
            try:
                window.set_mode(width, height, refresh, test_only=True)
            except window.WindowError:
                _make_mode(width, height, refresh, report)
            # Written down before the change, not after. If this application
            # is closed or killed while the desktop is still narrow, this file
            # is the only thing that knows what to put back.
            from . import deskmode

            deskmode.remember(mode_before, (width, height, refresh or mode_before[2]))
            window.set_mode(width, height, refresh)
            report(f"  desktop  {mode_before[0]}x{mode_before[1]}@{mode_before[2]} -> "
                   f"{width}x{height}@{refresh or mode_before[2]}", "good")
            time.sleep(0.5)

    # 3. Whatever runs alongside the game, started and confirmed up first --
    #    not launched in the same breath as CS2, which is how it used to race
    #    the game for a window.
    if companions_before or start_crosshairx:
        mark("companions")
        _bring_up_companions(companions_before, start_crosshairx, report, should_stop)

    # 4. Hand off to Steam.
    try:
        # Stopped while waiting on a companion (FACEIT AC can be waited on
        # indefinitely): leave without starting the game; the finally below
        # still puts the desktop back.
        if should_stop and should_stop():
            report("  stopped before CS2 was started", "warn")
            return 1
        mark("launching")
        report("  launching through Steam...", "")
        # Steam was open when the app started, so the app's own launch options
        # could not be written into Steam yet (they are put back whenever the
        # app is closed). Hand them to this launch instead.
        try:
            from . import pcstate

            borrowed = pcstate.for_launch(user)
        except Exception:
            borrowed = ""
        if borrowed:
            report(f"  adding the app's launch options for this game: {borrowed}", "dim")
        launch_via_steam(" ".join(part for part in (borrowed, size_args, extra_args) if part.strip()))

        if not wait:
            report("  launched; not waiting (desktop mode will not be restored automatically)", "warn")
            return 0

        # CS2 writes its own settings on shutdown, so a snapshot taken now is
        # the "before" for whatever gets changed in the menus this session.
        try:
            from . import gamewatch
            settings_before = gamewatch.take(user.video_cfg.parent)
        except Exception:
            settings_before = None

        mark("waiting")
        found = wait_for_window()
        if found is None:
            raise LaunchError("the game window never appeared within three minutes")

        report(f"  window   {found.title or GAME_PROCESS}  "
               f"{found.size[0]}x{found.size[1]}", "good")

        time.sleep(1.5)
        fresh = window.find_game_window(GAME_PROCESS) or found

        # 5. Windows' overlay-hook broker (the thing Xbox Game Bar and
        #    Crosshair X share) often has not attached to anything yet on a
        #    fresh boot, so Crosshair X's own overlay silently fails to draw
        #    until something wakes the broker and the game window loses and
        #    regains focus. This automates the fix the user found by hand --
        #    Win+G, wait, then one alt-tab -- so it is not something to
        #    remember every launch. Each step waits on what is actually on
        #    screen rather than a timer (see crosshairx.wake_overlay), which
        #    is what keeps Crosshair X's Game Bar widget from being left on
        #    its loading spinner. It runs before the fit below, on
        #    purpose: minimizing and restoring the window to force that
        #    focus change can nudge it a few pixels, and the fit is what
        #    puts it back exactly where it belongs.
        if start_crosshairx:
            from . import crosshairx
            if crosshairx.running():
                mark("waking overlay")
                report("  waking the Windows overlay broker for Crosshair X...", "dim")
                woke = crosshairx.wake_overlay(should_stop=should_stop)
                if woke.get("ok"):
                    report(f"  overlay broker warmed up ({woke.get('detail', '')})", "good")
                elif woke.get("error") != "cancelled":
                    report(f"  could not warm up the overlay broker: {woke.get('error')}", "warn")
                fresh = window.find_game_window(GAME_PROCESS) or fresh

        # 6. Sit it flush over the screen. With the desktop already at the
        #    target mode this is usually a no-op, but it corrects CS2 when it
        #    places the window off-origin or a pixel short -- and corrects
        #    for the overlay wake-up above, if that ran.
        if stretch_mode == "borderless":
            new_w, new_h = window.make_borderless(fresh)
            report(f"  fitted   {new_w}x{new_h} borderless at the screen origin", "good")
        else:
            new_w, new_h = fresh.size
            report("  exclusive fullscreen; the window is left to the game", "dim")

        report("", "")
        if stretch_mode == "borderless":
            report("  Alt-tab should now be instant. Waiting for you to quit...", "dim")
        else:
            report("  Running fullscreen. Waiting for you to quit...", "dim")
        mark("running")

        desktop_now = window.current_mode()
        recorder = telemetry.acquire_recorder(fresh.hwnd, {
            "resolution": f"{new_w}x{new_h}",
            "desktop_mode": f"{desktop_now[0]}x{desktop_now[1]}@{desktop_now[2]}",
            "stretched": stretch_mode == "borderless",
            "stretch_mode": stretch_mode,
            "borderless": stretch_mode == "borderless",
        })

        # Keep the stretch. The desktop mode is deliberately temporary (see
        # window.set_mode), so Windows hands it back whenever it re-evaluates
        # the display topology -- a monitor sleeping, the session locking,
        # another application taking exclusive fullscreen and releasing it.
        # Until now nothing re-asserted it, so the stretch was simply lost for
        # the rest of the session. This checks each tick and acts only on drift.
        heal = {"last": 0.0, "count": 0}
        COOLDOWN = 5.0

        def keep_stretched() -> None:
            if stretch_mode != "borderless":
                return
            now = time.monotonic()
            if now - heal["last"] < COOLDOWN:
                return
            try:
                state = window.check_stretch(width, height, GAME_PROCESS)
            except window.WindowError:
                return
            if state["mode_ok"] and state["window_ok"]:
                return
            heal["last"] = now
            try:
                fix = window.repair_stretch(width, height, GAME_PROCESS, refresh)
            except window.WindowError as exc:
                report(f"  could not restore the stretch: {exc}", "warn")
                return
            for line in fix["actions"]:
                heal["count"] += 1
                report(f"  restored {line}", "warn")

        try:
            exited = wait_for_exit(should_stop=should_stop, on_tick=keep_stretched)
        finally:
            record = telemetry.release_recorder(recorder, finish=True)
            if heal["count"]:
                report(f"  put the stretch back {heal['count']} time(s) during the session",
                       "warn")

        report("  game closed" if exited else "  stopped early at your request", "")

        # Only meaningful once CS2 has actually exited and flushed its files.
        if exited and settings_before is not None:
            try:
                from . import gamewatch
                after = gamewatch.take(user.video_cfg.parent)
                changed = gamewatch.compare(settings_before, after)
                if changed:
                    report(f"  you changed {len(changed)} setting(s) in-game:", "warn")
                    for entry in changed[:12]:
                        report(f"    {entry.describe()}", "warn")
                    if len(changed) > 12:
                        report(f"    and {len(changed) - 12} more", "dim")
                gamewatch.save_baseline(user.account_id, after)
            except Exception as exc:
                report(f"  could not compare in-game settings: {exc}", "dim")
        report(f"  played for {round(record.duration / 60, 1)} min", "")
        for note in record.notes:
            report(f"  {note}", "dim")
        return 0

    finally:
        # 5. Always give the desktop back, including on Ctrl+C or a failure.
        mark("restoring")
        if mode_before is not None:
            from . import deskmode

            try:
                window.restore_mode()
                report(f"  desktop restored to {mode_before[0]}x{mode_before[1]}@{mode_before[2]}", "good")
                deskmode.forget()
            except window.WindowError as exc:
                # Asking Windows for the registry mode is one way to put the
                # desktop back and it has just failed, so the mode is set
                # outright instead rather than leaving somebody stranded on a
                # narrow desktop with an apology.
                report(f"  could not restore the desktop mode: {exc}", "warn")
                try:
                    window.set_mode(mode_before[0], mode_before[1], mode_before[2],
                                    persist=True)
                    report(f"  desktop set back to {mode_before[0]}x{mode_before[1]}"
                           f"@{mode_before[2]} the direct way", "good")
                    deskmode.forget()
                except window.WindowError as second:
                    # The record is deliberately left in place: the status
                    # poll will keep trying, and Fix It can do it by hand.
                    report(f"  and could not set it directly either: {second}", "bad")
                    report(f"  set it back manually: {mode_before[0]}x{mode_before[1]} "
                           f"@ {mode_before[2]} Hz, or use Fix It > Put the resolution back",
                           "dim")
        if scaling_before is not None:
            # The scaling was only changed to make this session fill the screen.
            # Leaving it changed would quietly alter how every other program
            # renders a non-native mode, so it goes back with the desktop.
            display_id, previous = scaling_before
            try:
                from . import scaling as _scaling
                put_back = _scaling.set_scaling(display_id, previous, apply=True)
                if put_back.get("ok"):
                    report(f"  display scaling restored to "
                           f"{_scaling.NAMES.get(previous, previous)}", "good")
                else:
                    report(f"  could not restore display scaling: "
                           f"{put_back.get('error', 'unknown reason')}", "warn")
            except Exception as exc:
                report(f"  could not restore display scaling: {exc}", "warn")


class LaunchSession:
    """A run of :func:`play` on its own thread, with a pollable status.

    The web front end cannot block for the length of a gaming session, so it
    starts one of these and polls. Everything it needs to render lives in
    :meth:`snapshot`.
    """

    PHASES = ("idle", "preparing", "switching", "companions", "launching",
              "waiting", "running", "restoring", "done", "error")

    def __init__(self, user: steam.SteamUser, width: int, height: int,
                 refresh: int = 0, stretch_mode: str = "borderless",
                 patch_video: bool = True, extra_args: str = "",
                 companions_before: Optional[List[Dict[str, Any]]] = None,
                 start_crosshairx: bool = False) -> None:
        self.user = user
        self.width = width
        self.height = height
        self.refresh = refresh
        self.stretch_mode = stretch_mode
        self.patch_video = patch_video
        # Passed to Steam for this launch only -- "+playdemo ..." for the
        # watch-now button. Never written into the stored launch options.
        self.extra_args = extra_args
        # Started and confirmed running before CS2 is, not alongside it.
        self.companions_before = companions_before
        self.start_crosshairx = start_crosshairx

        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        self.phase = "idle"
        self.error: Optional[str] = None
        self.backup_stamp: Optional[str] = None
        self.started_at: Optional[float] = None
        self.lines: List[Dict[str, str]] = []

    # -- plumbing ---------------------------------------------------------
    def _say(self, message: str, tag: str = "") -> None:
        with self._lock:
            self.lines.append({"text": message.strip(), "tag": tag})

    def _phase(self, name: str) -> None:
        with self._lock:
            self.phase = name

    @property
    def active(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def snapshot(self) -> Dict[str, object]:
        with self._lock:
            return {
                "phase": self.phase,
                "active": self.active,
                "error": self.error,
                "backup": self.backup_stamp,
                "elapsed": round(time.monotonic() - self.started_at, 1) if self.started_at else 0,
                "lines": list(self.lines),
            }

    # -- control ----------------------------------------------------------
    def start(self) -> None:
        if self.active:
            raise LaunchError("a launch is already in progress")
        self._stop.clear()
        self.error = None
        self.lines = []
        self.started_at = time.monotonic()
        self._thread = threading.Thread(target=self._run, daemon=True, name="cs2cfg-launch")
        self._thread.start()

    def stop(self, close_game: bool = False, force: bool = True) -> str:
        """Stop watching, and optionally close the game itself.

        Without ``close_game`` this only ends the watch and restores the
        desktop, leaving CS2 running — which is what you want if you meant to
        keep playing. With it, the game is asked to close and then ended if it
        will not.
        """
        result = ""
        if close_game:
            found = window.find_game_window(GAME_PROCESS)
            if found is None:
                result = "the game was not running"
            else:
                result = window.close_process_window(found.hwnd, force=force)
                self._say(f"  {result}", "good" if "closed" in result or "ended" in result else "warn")
        self._stop.set()
        return result

    def _run(self) -> None:
        session = BackupSession(note="play: seamless borderless launch")
        try:
            play(
                self.user, self.width, self.height, self.refresh,
                stretch_mode=self.stretch_mode, patch_video=self.patch_video, wait=True,
                extra_args=self.extra_args,
                session=session, say=self._say,
                should_stop=self._stop.is_set, phase=self._phase,
                companions_before=self.companions_before,
                start_crosshairx=self.start_crosshairx,
            )
            self._phase("done")
        except (LaunchError, steam.SteamError, window.WindowError) as exc:
            with self._lock:
                self.error = str(exc)
            self._say(f"  {exc}", "bad")
            self._phase("error")
        except Exception as exc:  # never leave the page spinning on a surprise
            with self._lock:
                self.error = f"{type(exc).__name__}: {exc}"
            self._say(f"  unexpected failure: {exc}", "bad")
            self._phase("error")
        finally:
            if not session.empty:
                with self._lock:
                    self.backup_stamp = session.stamp
