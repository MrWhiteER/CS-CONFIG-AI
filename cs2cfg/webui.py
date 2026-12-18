"""Local web front end.

A third face over the same functions the CLI and Tkinter GUI call. It exists
because a native window cannot be embedded in a browser pane, and looking at
the tool beside the thing you are editing is worth a small server.

Security posture, since this process can write to Steam's files:

* Bound to 127.0.0.1 only. Never reachable from the network.
* Mutating endpoints require a token minted at startup and embedded in the
  page, so a hostile page in the same browser cannot drive it by guessing the
  port. The Host header is checked for the same reason.
* GET endpoints are read-only by construction.
"""

from __future__ import annotations

import gzip
import json
import mimetypes
import os
import re
import secrets
import sys
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import parse_qs

from . import __version__, backup, cfglang, emit, profiles, steam, window, verification
from .hardware import Machine, ProbeError, detect
from .kb import KnowledgeBase
from .profile import Profile, build_profile, plan_launch_options

from .paths import bundle_root

# The config holding the demo key bind. Its own file, like the crosshair one,
# so picking a demo never rewrites anything that was applied deliberately.
DEMO_CFG = "demo.vcfg"
# What that key execs. Rewritten whenever a demo is chosen, so the choice
# takes effect in a session that is already running.
DEMO_NOW = "demo_now.vcfg"

WEB_ROOT = bundle_root() / "web"
ALLOWED_HOSTS = ("127.0.0.1", "localhost", "[::1]")


class State:
    """Everything shared between requests, guarded by one lock.

    Hardware detection takes a few seconds, so the result is cached and reused
    until the page explicitly asks for a rescan.
    """

    def __init__(self, cfg_folder: str, cfg_name: str) -> None:
        from .paths import user_data_dir
        self.verification_path = user_data_dir() / "applied-verification.json"
        self.verification_receipt = verification.load(self.verification_path)
        self.token = secrets.token_urlsafe(24)
        self.kb = KnowledgeBase()
        self.cfg_folder = cfg_folder
        self.cfg_name = cfg_name
        self.lock = threading.Lock()
        self.machine: Optional[Machine] = None
        self.steam_root: Optional[Path] = None
        self.cs2_install: Optional[Path] = None
        self.users: list = []
        self.launch: Optional[Any] = None   # launcher.LaunchSession, once one starts
        self.ingame: Optional[Any] = None   # gamewatch.Watcher, started on demand
        self.cfg_scan: Optional[Any] = None  # cfgscan.ScanResult of the last scan
        self.config_import: Optional[Dict[str, Any]] = None  # bounded wizard snapshot
        self.updates: Optional[Any] = None   # updates.Checker, started on demand
        self.demo: Optional[Any] = None      # _DemoJob, while one is downloading
        self.faceit: Optional[Dict[str, Any]] = None  # cached profile + history
        self.stats_token = ""                # secret for CS2's stats GSI feed
        self.stats_heard = False             # CS2 has sent the feed this run
        self.stats_recorder: Optional[Any] = None  # matchlog.Recorder, once set up
        self.stats_on = True                 # player lets matches be recorded
        self.stats_feed: Optional[Any] = None  # (install finder, port) for the feed file
        self.stats_store: Optional[Any] = None     # matchlog.Store
        self.sync: Optional[Any] = None      # autosync.Loop, once started
        self.server_ping: Optional[Any] = None  # on-demand Valve relay survey
        from .goxlr import Controller
        self.goxlr = Controller()            # no I/O or background work at startup
        self.server_lock: Optional[Any] = None  # firewall + read-only console observer
        from .overlay.service import OverlayService

        self.overlay = OverlayService()  # Inert until enabled in preferences.
        self.overlay.pinned_context = lambda: _overlay_pinned_context(self)
        self.overlay.lineups_art = lambda key: _lineups_art(self, key)
        from .rgb import RgbSync

        # Inert until switched on in preferences; remembers the last board so
        # the lights come up at start without the keyboard tab being opened.
        self.rgb = RgbSync(cache=user_data_dir() / "rgb-board.json")
        from .mouse import MouseControl

        # Mouse speed and polling rate, set on the mouse itself. Touches the
        # mouse only when asked, or at start when a speed was chosen.
        self.mouse = MouseControl()

    def refresh(self, rescan: bool = False) -> None:
        if self.machine is None or rescan:
            self.machine = detect()
        if self.steam_root is None or rescan:
            try:
                self.steam_root = steam.find_steam_root()
                self.cs2_install = steam.find_cs2_install(self.steam_root)
                self.users = steam.list_users(self.steam_root)
            except steam.SteamError:
                self.steam_root = None
                self.users = []

    def user_for(self, account: Optional[str]) -> steam.SteamUser:
        if not self.users:
            raise steam.SteamError("no Steam account with CS2 data was found")
        if account:
            match = next((u for u in self.users if u.account_id == str(account)), None)
            if match is None:
                raise steam.SteamError(f"account {account} not found")
            return match
        return self.users[0]


def _measured_fps() -> Optional[Dict[str, Any]]:
    """The frame rate CS2 really reached in recent games, or None."""
    try:
        from . import telemetry
        return telemetry.measured_fps(telemetry.load_sessions(40))
    except Exception:
        return None


def _frame_goal(machine: Machine, value: Any) -> Optional[int]:
    """A chosen frame rate goal, kept only if it is a real monitor's refresh rate.

    The goal used to be typed freely, so 400 could be asked of a PC that
    reaches 250: the plan then dropped every setting to its lowest for frames
    that never came. Only a rate an attached monitor really runs at is kept;
    anything else (including a number saved by an older version) falls back
    to the main monitor's refresh rate.
    """
    try:
        wanted = int(value)
    except (TypeError, ValueError):
        return None
    displays = getattr(machine, "displays", None) or []
    rates = {int(round(d.refresh)) for d in displays if d.refresh}
    return wanted if wanted in rates else None


def _machine_payload(machine: Machine, state: State) -> Dict[str, Any]:
    cpu, gpu = machine.cpu, machine.gpu
    return {
        "cpu": {
            "name": cpu.name, "cores": cpu.cores, "threads": cpu.threads,
            "hybrid": cpu.likely_hybrid,
        } if cpu else None,
        "gpu": {
            "name": gpu.name, "vram_gb": gpu.vram_gb,
            "driver": gpu.driver_version, "driver_date": gpu.driver_date,
        } if gpu else None,
        "ram_gb": machine.ram_gb,
        "ram_speed": machine.ram_speed_mts,
        "os": f"{machine.os_caption} (build {machine.os_build})",
        "power_plan": machine.power_plan,
        "displays": [
            {"width": d.width, "height": d.height, "refresh": d.refresh,
             "primary": d.primary, "confident": d.confident_refresh}
            for d in machine.displays
        ],
        "measured_fps": _measured_fps(),
        "cs2_install": str(state.cs2_install) if state.cs2_install else None,
        "steam_path": str(state.steam_root) if state.steam_root else None,
        "steam_running": steam.steam_running(),
        "accounts": [
            {"id": u.account_id, "label": u.label, "has_video": u.video_cfg.exists()}
            for u in state.users
        ],
    }


def _plan_payload(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    state.refresh()
    user = state.user_for(body.get("account"))
    kb = state.kb

    current_video = steam.read_video_cfg(user)
    current_launch = steam.read_launch_options(user)
    target = body.get("target_fps")

    profile = build_profile(
        state.machine, kb,
        intent=body.get("intent", "balanced"),
        target_fps=_frame_goal(state.machine, target),
        current_video=current_video,
        hide_crosshair=bool(body.get("hide_crosshair")),
        load_bias=str(body.get("load_bias") or "auto"),
    )
    launch = plan_launch_options(
        current_launch, state.machine, kb,
        exec_path=_exec_entry_point(
            steam.cfg_dir(state.cs2_install) if state.cs2_install else Path("."),
            state.cfg_folder, state.cfg_name),
    )

    settings = []
    for key in sorted(profile.video):
        value = profile.video[key]
        before = current_video.get(key)
        try:
            before_label = kb.label(key, int(before)) if before is not None else None
        except ValueError:
            before_label = before
        after_label = kb.label(key, value)
        settings.append({
            "key": key,
            "name": kb.ui_name(key),
            "before": before_label,
            "after": after_label,
            # A few settings store more values than the menu has names for, so
            # two different values can share a label. The page needs the raw
            # numbers to keep such a change from reading as a no-op.
            "before_raw": before,
            "after_raw": str(value),
            "same_label": before_label == after_label,
            "changed": before is None or str(value) != before,
            "reason": profile.video_reasons.get(key, ""),
        })

    return {
        "account": user.account_id,
        "tier": profile.tier,
        "intent": profile.intent,
        "description": kb.video["intents"][profile.intent]["description"],
        "cpu_score": round(profile.cpu_match.index),
        "gpu_score": round(profile.gpu_match.index),
        "cpu_exact": profile.cpu_match.exact,
        "gpu_exact": profile.gpu_match.exact,
        "cpu_note": profile.cpu_match.note,
        "gpu_note": profile.gpu_match.note,
        "cpu_ceiling": profile.cpu_ceiling,
        "gpu_ceiling": profile.gpu_ceiling,
        "bottleneck": profile.bottleneck,
        "estimated_fps": profile.estimated_fps,
        "target_fps": profile.target_fps,
        "headroom": round(profile.headroom, 2),
        "settings": settings,
        "changed_count": sum(1 for s in settings if s["changed"]),
        "launch_current": current_launch,
        "launch_new": launch.line,
        "launch_removed": [{"option": o, "reason": r} for o, r in launch.removed],
        "launch_added": [{"option": o, "reason": r} for o, r in launch.added],
        "advisories": [
            {"level": a.level, "title": a.title, "detail": a.detail}
            for a in profile.advisories
        ],
    }


def _exec_entry_point(cfg_root, folder: str, name: str) -> str:
    from . import starter

    return starter.launch_exec_path(cfg_root, folder, name)


def _scaling_step() -> Dict[str, Any]:
    """Set the display to stretch a narrow mode, as part of applying settings.

    Persisted rather than restored afterwards. The launcher borrows the setting
    for one session and gives it back, because it changed something nobody
    asked it to; this is somebody pressing Apply, so the change is theirs and
    it stays. It also means the launcher then finds nothing to do.

    The previous value is reported rather than backed up. Backups here are a
    file-restore mechanism and this is a driver setting, so saying what it was
    is the honest version of undo -- `cs2cfg scaling --mode aspect` puts it back.
    """
    from . import scaling

    what = "Display scaling"
    try:
        result = scaling.ensure_fill(apply=True, persist=True)
    except Exception as exc:                # never fail an apply over this
        return {"ok": False, "what": what, "detail": str(exc)}

    expected = {"display_id": result.get("display_id"),
                "expected": result.get("scaling", scaling.PREFERRED)}
    if result.get("already"):
        return {"ok": True, "what": what,
                "verification": expected,
                "detail": "already full-screen; a stretched mode fills the panel"}
    if not result.get("ok"):
        return {"ok": False, "what": what,
                "detail": result.get("error", "could not be read")}
    if not result.get("changed"):
        return {"ok": True, "what": what, "verification": expected,
                "detail": result.get("note", "unchanged")}
    return {"ok": True, "what": what,
            "verification": expected,
            "changes": [{"name": what, "before": result.get("was"), "after": "Full-screen"}],
            "detail": f"{result.get('was', 'letterboxed')} -> full-screen, "
                      f"so a stretched resolution has no black bars down the sides"}


def _record_verification(state, user, profile, launch, body, steps, generated=None):
    """Record intended values, never infer success from the write response."""
    checks = []
    by_name = {s["what"]: s for s in steps}
    generated = generated or {}

    def add(label, what, **spec):
        step = by_name.get(what)
        if step and step.get("skipped"):
            spec = {"kind": "unavailable", "detail": "Not written: " + step["detail"]}
        elif step and not step["ok"]:
            spec["failed"] = step["detail"]
        checks.append({"label": label, **spec})

    if body.get("write_video", True):
        for key, value in sorted(profile.video.items()):
            add("CS2 · " + state.kb.ui_name(key), "cs2_video.txt", kind="video",
                user=str(user.path), key=key, expected=str(value))
    if body.get("write_cfg", True) and state.cs2_install:
        root = steam.cfg_dir(state.cs2_install) / state.cfg_folder
        add(state.cfg_name, state.cfg_name, kind="text", path=str(root / state.cfg_name),
            expected=generated[state.cfg_name])
        add("Launch options reference", "launch_options_generated.txt", kind="text",
            path=str(root / "launch_options_generated.txt"),
            expected=generated["launch_options_generated.txt"])
        if body.get("link_autoexec"):
            add("Autoexec link", "autoexec.vcfg", kind="exec", path=str(root / "autoexec.vcfg"),
                expected=f"{state.cfg_folder}/{state.cfg_name}")
    elif body.get("write_cfg", True):
        checks.append({"label": "Config files", "kind": "unavailable",
                       "detail": "Not written: CS2 install was not found."})
    if body.get("write_launch", True):
        add("Steam launch options", "Steam launch options", kind="launch",
            user=str(user.path), expected=launch.line)
    if body.get("fix_scaling", True):
        add("Display scaling", "Display scaling", kind="scaling",
            **by_name.get("Display scaling", {}).get("verification", {}))
    checks.extend(verification.system_checks(state.cs2_install, state.verification_path.parent))
    receipt = {"checks": checks, "account": user.account_id,
               "intent": profile.intent, "applied_at": time.time(),
               "selection": {"intent": profile.intent,
                             "target_fps": _frame_goal(getattr(state, "machine", None),
                                                         body.get("target_fps")),
                             "load_bias": body.get("load_bias") or "auto",
                             "hide_crosshair": bool(body.get("hide_crosshair"))}}
    state.verification_receipt = receipt
    result = verification.check(receipt)
    try:
        verification.save(state.verification_path, receipt)
    except OSError:
        receipt["storage_warning"] = "Receipt could not be saved; available for this session only."
        result["storage_warning"] = receipt["storage_warning"]
    return result


def _verification(state):
    return verification.check(verification.with_system_checks(
        state.verification_receipt, state.cs2_install, state.verification_path.parent))


def _profile_convar_changes(path: Path, profile: Profile) -> List[Dict[str, Any]]:
    try:
        previous = path.read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        previous = ""
    after = {name: value for name, value, _ in profile.convars}
    before = {}
    generated = emit.GENERATED_MARKER in previous
    for line in cfglang.parse(previous).lines:
        for cmd in line.commands:
            if len(cmd.args) == 1 and (cmd.lname in after or
                                       (generated and cmd.lname != "echo")):
                before[cmd.lname] = cmd.arg_text(0)
    return [{"name": name, "before": before.get(name), "after": after.get(name, "Removed")}
            for name in sorted(before.keys() | after.keys())
            if before.get(name) != after.get(name)]


def _apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    state.refresh()
    user = state.user_for(body.get("account"))
    kb = state.kb
    steps = []
    generated = {}

    target = body.get("target_fps")
    profile = build_profile(
        state.machine, kb,
        intent=body.get("intent", "balanced"),
        target_fps=_frame_goal(state.machine, target),
        current_video=steam.read_video_cfg(user),
        hide_crosshair=bool(body.get("hide_crosshair")),
        load_bias=str(body.get("load_bias") or "auto"),
    )
    launch_before = steam.read_launch_options(user)
    launch = plan_launch_options(
        launch_before, state.machine, kb,
        exec_path=_exec_entry_point(
            steam.cfg_dir(state.cs2_install) if state.cs2_install else Path("."),
            state.cfg_folder, state.cfg_name),
    )

    # Steam and CS2 each keep one file in memory and rewrite it on exit, so a
    # write made underneath either one is undone the moment it closes.
    #
    # Each endangers its own file and nothing else: Steam holds
    # localconfig.vdf, CS2 holds cs2_video.txt. So only the step at risk
    # stands down. Refusing the whole apply over one of them -- which is what
    # this did -- threw away every other write that was perfectly safe, and
    # Steam being up is the normal state of a machine somebody is about to
    # play on. It read as the picture settings being broken when nothing had
    # even been attempted.
    skipped: List[Dict[str, Any]] = []

    write_video = bool(body.get("write_video", True))
    if write_video and steam.cs2_running():
        write_video = False
        skipped.append({
            "what": "cs2_video.txt",
            "detail": "CS2 is running, and rewrites this file when it quits -- the picture "
                      "settings would be put back the moment you closed the game, V-Sync "
                      "included. Close CS2 and apply again."})

    write_launch = bool(body.get("write_launch", True))
    if write_launch and steam.steam_running():
        write_launch = False
        skipped.append({
            "what": "Steam launch options",
            "detail": "Steam is running, and rewrites localconfig.vdf when it exits, so this "
                      "would be lost. Close Steam and apply again."})

    # Nothing left to do is still worth saying plainly, rather than reporting
    # a successful apply that wrote nothing at all.
    writes_anything = (write_video or write_launch
                       or bool(body.get("write_cfg", True) and state.cs2_install)
                       or bool(body.get("fix_scaling", True)))
    if skipped and not writes_anything:
        return {"ok": False, "error": skipped[0]["detail"], "skipped": skipped}

    session = backup.BackupSession(note=f"web apply {profile.intent}/tier {profile.tier}")

    video_changes: List[Dict[str, Any]] = []
    if write_video:
        try:
            diff = steam.write_video_cfg(user, profile.video, session)
            for key, (was, now) in sorted(diff.items()):
                try:
                    before = kb.label(key, int(was)) if was is not None else None
                except (TypeError, ValueError):
                    before = was
                video_changes.append({"name": kb.ui_name(key), "before": before,
                                      "after": kb.label(key, int(now))})
            steps.append({"ok": True, "what": "cs2_video.txt",
                          "detail": f"{len(diff)} setting(s) changed"})
        except (steam.SteamError, OSError) as exc:
            steps.append({"ok": False, "what": "cs2_video.txt", "detail": str(exc)})

    if body.get("write_cfg", True) and state.cs2_install:
        root = steam.cfg_dir(state.cs2_install)
        target_path = root / state.cfg_folder / state.cfg_name
        notes = root / state.cfg_folder / "launch_options_generated.txt"
        for path, content in (
            (target_path, emit.render_cfg(profile, kb, state.cfg_name)),
            (notes, emit.render_launch_notes(profile, launch.line, launch.removed, launch.added)),
        ):
            generated[path.name] = content
            try:
                changes = []
                if path == target_path:
                    changes = _profile_convar_changes(path, profile)
                emit.write_text_file(path, content, session)
                steps.append({"ok": True, "what": path.name, "detail": str(path),
                              "changes": changes})
            except OSError as exc:
                steps.append({"ok": False, "what": path.name, "detail": str(exc)})

        if body.get("link_autoexec"):
            try:
                result = emit.ensure_exec_line(
                    root / state.cfg_folder / "autoexec.vcfg",
                    f"{state.cfg_folder}/{state.cfg_name}", session
                )
                step = {"ok": True, "what": "autoexec.vcfg", "detail": result}
                if result.startswith("appended "):
                    step["changes"] = [{"name": "Autoexec line", "before": None,
                                        "after": f'exec "{state.cfg_folder}/{state.cfg_name}"'}]
                elif result.startswith("autoexec not found"):
                    step.update(ok=False, skipped=True)
                steps.append(step)
            except OSError as exc:
                steps.append({"ok": False, "what": "autoexec.vcfg", "detail": str(exc)})

    if write_launch:
        try:
            action = steam.write_launch_options(user, launch.line, session)
            changes = []
            if launch_before != launch.line:
                changes.append({"name": "Steam launch options", "before": launch_before or "None",
                                "after": launch.line or "None"})
            steps.append({"ok": True, "what": "Steam launch options", "detail": action,
                          "changes": changes})
        except (steam.SteamError, OSError) as exc:
            steps.append({"ok": False, "what": "Steam launch options", "detail": str(exc)})

    if body.get("fix_scaling", True):
        steps.append(_scaling_step())

    # Listed after what was written, and marked as stood down rather than
    # failed: a step that was never attempted is not a step that went wrong.
    for stood_down in skipped:
        steps.append({"ok": False, "skipped": True, **stood_down})

    # CS2's NVIDIA profile follows the mode too and reports each driver change.
    nv = None
    if body.get("write_nvidia", True):
        try:
            nv = _nvidia_apply(state, profile.intent)
        except Exception as exc:            # never fail an apply over the driver
            nv = {"ok": False, "error": str(exc)}
        if nv is not None:
            steps.append({"ok": bool(nv.get("ok")), "what": "NVIDIA settings for CS2",
                          "detail": (f"{len(nv.get('changed') or [])} setting(s) changed"
                                     if nv.get("ok") else nv.get("error", ""))})

    backup.prune()
    verified = _record_verification(state, user, profile, launch, body, steps, generated)
    return {"ok": True, "steps": steps, "skipped": skipped, "verification": verified,
            "video": video_changes, "nvidia": nv,
            "backup": None if session.empty else session.stamp}


# --- Settings -> NVIDIA ------------------------------------------------------
# CS2's own NVIDIA profile: the few settings each Launcher mode manages, the
# player's own choices on top ("Set manually"), and the full list.

def _nvidia_manual() -> Dict[str, int]:
    from .cli import load_prefs

    manual = load_prefs().get("nvidia_manual") or {}
    return {str(k): int(v) for k, v in manual.items() if isinstance(v, int)}


def _nvidia_ready(state: State) -> bool:
    gpu = state.machine.gpu if state.machine else None
    return bool(gpu and gpu.is_nvidia)


def _nvidia_panel(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import elevated, nvidia

    intent = str(body.get("intent") or "balanced")
    out = nvidia.panel(intent, _nvidia_manual())
    return {"ok": True, **out, "helper": elevated.status()}


def _nvidia_set(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """One setting: the player's own value, or back to what the mode manages.

    ``manual`` true keeps ``value`` as the player's choice; every Launcher mode
    leaves it alone from then on. ``manual`` false hands it back: the mode's
    value if the mode manages it, otherwise NVIDIA's own (the setting removed
    from CS2's profile).
    """
    from . import nvidia
    from .cli import load_prefs, save_prefs

    try:
        setting_id = int(str(body.get("id")), 16)
    except (TypeError, ValueError):
        return {"ok": False, "error": "That is not an NVIDIA setting."}
    key = nvidia.hex_id(setting_id)
    intent = str(body.get("intent") or "balanced")
    prefs = load_prefs()
    manual = dict(prefs.get("nvidia_manual") or {})
    if body.get("manual"):
        value = body.get("value")
        if value is None:
            value = (nvidia.read_cs2([setting_id]).get(setting_id)
                     if body.get("keep_current") else None)
        if not isinstance(value, int) or isinstance(value, bool):
            managed = nvidia.MANAGED.get(intent, {})
            value = managed.get(setting_id)
            if value is None:
                return {"ok": False, "error": "Pick a value for this setting first."}
        result = nvidia.write_cs2({setting_id: value})
        if result.get("ok"):
            manual[key] = int(value)
    else:
        managed = nvidia.MANAGED.get(intent, {})
        result = nvidia.write_cs2({setting_id: managed.get(setting_id)})
        if result.get("ok"):
            manual.pop(key, None)
    if result.get("ok"):
        prefs["nvidia_manual"] = manual
        save_prefs(prefs)
    return result


def _nvidia_apply(state: State, intent: str) -> Optional[Dict[str, Any]]:
    """Bring CS2's NVIDIA profile in line with the mode. None on a PC without NVIDIA."""
    from . import nvidia

    state.refresh()
    if not _nvidia_ready(state):
        return None
    return nvidia.apply_intent(intent, _nvidia_manual())


def _revert(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    target = backup.find_set(body.get("stamp") or "latest")
    if target is None:
        return {"ok": False, "error": "no backup found"}
    if any("localconfig.vdf" in f for f in target.files) and steam.steam_running():
        return {"ok": False, "error":
                "Steam is running and this backup includes localconfig.vdf. Close Steam first."}
    return {"ok": True, "stamp": target.stamp, "lines": backup.restore(target)}


def _play(state: State, body: Dict[str, Any], workshop_args: str = "") -> Dict[str, Any]:
    # First thing, before anything is written or any mode is switched. The
    # launcher refuses this too, but by then a display mode may already have
    # been changed for a launch that cannot happen.
    if steam.cs2_running():
        return {"ok": False, "error":
                "CS2 is already running. Close it before launching again -- "
                "starting a second copy is what makes the machine crawl."}
    """Start a launch. Always through Steam; never by running cs2.exe."""
    from .launcher import LaunchError, LaunchSession

    state.refresh()
    if state.launch is not None and state.launch.active:
        return {"ok": False, "error": "a launch is already in progress"}

    user = state.user_for(body.get("account"))
    video = steam.read_video_cfg(user)
    width = int(body.get("width") or video.get("setting.defaultres") or 0)
    height = int(body.get("height") or video.get("setting.defaultresheight") or 0)

    display = state.machine.primary_display if state.machine else None
    if not (width and height) and display:
        width, height = display.width, display.height
    if not (width and height):
        return {"ok": False, "error": "no resolution to launch at; set one explicitly"}
    # The screen CS2 plays on: the player's pick on this PC, else the main
    # one. A size saved for a bigger screen (another PC) falls back to the
    # most this screen can show.
    game, picked = None, None
    try:
        from . import thispc

        found = thispc.screens()
        picked = thispc.game_device()
        game = next((x for x in found if x["device"] == picked), None) if picked else \
            next((x for x in found if x["primary"]), None)
        if game and game["native"] and not body.get("width") and \
                width * height > game["native"][0] * game["native"][1]:
            width, height = game["native"]
    except Exception:
        game = None

    refresh = int(body.get("refresh") or (game["refresh"] if picked and game else 0)
                  or (display.refresh if display else 0))
    stretch_mode = body.get("stretch_mode") or "borderless"
    # Earlier names, kept working so a saved preference does not break.
    stretch_mode = {"window": "borderless", "desktop": "borderless",
                    "none": "fullscreen"}.get(stretch_mode, stretch_mode)
    if stretch_mode not in ("borderless", "fullscreen"):
        return {"ok": False, "error": f"unknown launch mode {stretch_mode!r}"}

    if stretch_mode == "borderless":
        try:
            window.set_mode(width, height, refresh, test_only=True)
        except window.WindowError as exc:
            # The launcher adds the mode to the NVIDIA driver on its own.
            from . import customres
            if not customres.can_make():
                return {"ok": False, "error":
                        f"{exc}. This PC has no NVIDIA driver to add it to, so pick another "
                        f"resolution or native aspect."}

    # Watch now: start the game already playing a demo. Only for this launch,
    # and only for a demo that is actually in the replay folder -- the name
    # comes from the page and ends up on a command line.
    extra = ""
    watch = str(body.get("watch_demo") or "")
    if watch:
        from . import demos

        folder = _replays(state)
        known = {d["name"] for d in demos.installed(folder)} if folder else set()
        if watch not in known:
            return {"ok": False, "error": f"there is no demo called {watch!r}"}
        extra = "+" + demos.play_command(watch).replace('"', "")

    if workshop_args and not watch:
        extra = workshop_args

    # Anything Watch left behind, cleared before this launch rather than
    # after the last one: the game had to still be able to use it.
    _settle_demo(state, bool(watch))

    # The crosshair, settled before the game starts rather than after: CS2
    # reads its configs once at startup, so a file written later is a file the
    # session never sees.
    crosshair = _settle_crosshair(state, body)

    # Windows' own per-application graphics settings, if that switch is on.
    # Before the game starts, because Windows reads them when the process is
    # created. Never allowed to stop the launch.
    win_graphics = _settle_win_graphics(state, bool(body.get("win_graphics_auto")))

    # Whatever the player wants up before the game, gathered here so the
    # launch thread can start and confirm every one of them before CS2 is
    # handed to Steam -- not alongside it, which is how this used to race
    # Crosshair X for a window.
    from . import companions, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    companions_before = [c for c in companions.listed(ui) if c["with_game"]]
    from . import apps
    ts_server = ui.get("teamspeak_server", {})
    if isinstance(ts_server, dict) and ts_server.get("enabled"):
        try:
            companions_before.append({"name": "TeamSpeak server", "url": apps.join_url(ts_server)})
        except ValueError:
            pass  # Invalid old preferences must never prevent CS2 starting.

    # The brightness this session starts from, so a change made in the
    # game's menu can be offered for saving afterwards. Never stops a launch.
    try:
        from . import brightness

        brightness.remember_launch(user.account_id, user.video_cfg.parent,
                                   _brightness_scan(state, user.account_id))
    except Exception:
        pass

    state.launch = LaunchSession(user, width, height, refresh, stretch_mode,
                                 patch_video=bool(body.get("patch_video", True)),
                                 extra_args=extra,
                                 companions_before=companions_before,
                                 start_crosshairx=bool(body.get("crosshairx_launch")))
    try:
        state.launch.start()
    except LaunchError as exc:
        return {"ok": False, "error": str(exc)}

    return {"ok": True, "width": width, "height": height, "refresh": refresh,
            "stretch_mode": stretch_mode,
            "crosshair": crosshair, "win_graphics": win_graphics}


def _stand_down(state: State, game_running: bool) -> Dict[str, Any]:
    """Put back anything that was armed for a launch, once the launch is over.

    Reported: a demo chosen with Watch played again on the next launch, and
    the one after that. Clearing it was tied to launching through this
    application, so a game started from Steam -- or a session this application
    was not running for, or a crash -- left it armed indefinitely.

    So it is not tied to launching any more. The rule is simply: the game is
    not running, therefore nothing should still be armed for it.

    The trap is that the game is also not running in the half-minute between
    pressing Watch and the game appearing, and clearing it then would disarm
    the very launch it was meant for. So a one-shot is only stood down once
    this has actually seen the game up since it was armed -- or once this
    application has been restarted, which means the launch it belonged to is
    over whatever happened to it.
    """
    out: Dict[str, Any] = {}
    seen = getattr(state, "_saw_game", False)
    if game_running:
        state._saw_game = True
        return out
    # Not running. Either it has been and gone, or this is a fresh start.
    fresh = not getattr(state, "_watched_once", False)
    state._watched_once = True
    if not (seen or fresh):
        return out

    state._saw_game = False
    try:
        if _settle_demo(state, watching=False):
            out["demo_cleared"] = True
    except Exception:
        pass
    return out


def _settle_demo(state: State, watching: bool) -> bool:
    """Drop a one-shot demo bind once the launch it was for is over.

    Watch binds the demo to a key as a fallback, because +playdemo runs while
    the game is still starting and does not always take. That bind is for one
    launch only -- a key that silently loads last week's match three sessions
    later is worse than no key at all -- so the next launch that is not a
    watch clears it. A bind asked for with "Put on a key" is deliberate and is
    left alone.

    Never fatal: this is tidying up beside a launch, not part of it.
    """
    from .cli import load_prefs, save_prefs

    if watching:
        return False
    try:
        account = _active_account(state)
        prefs = load_prefs()
        if not profiles.ui_for(prefs, account).get("demo_once"):
            return False

        profiles.remember(prefs, account,
                          {"demo_pick": "", "demo_once": False})
        save_prefs(prefs)

        if state.cs2_install:
            # The payload, not the bind. Once its file says nothing the bind
            # is harmless, and rewriting the bind would only take effect after
            # another restart anyway.
            from . import demos

            target = steam.cfg_dir(state.cs2_install) / state.cfg_folder / DEMO_NOW
            if target.exists():
                emit.write_text_file(
                    target, demos.render_now(""),
                    backup.BackupSession(note="play: clear one-shot demo"))
        return True
    except Exception:
        return False


def _settle_crosshair(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Point the game's crosshair at whatever the Crosshair X switch says.

    Runs on every launch, in both directions: switch on and the game stops
    drawing one, switch back off and it starts again. Without the second half
    somebody would turn the overlay off and spend a round wondering where
    their crosshair went.

    Never fatal. This is a convenience beside the launch, and a crosshair that
    could not be written is not a reason to refuse to start the game.
    """
    from . import crosshairx

    try:
        hide = bool(body.get("hide_crosshair"))
        starting = bool(body.get("crosshairx_launch"))

        found = None
        if state.steam_root is not None:
            found = crosshairx.find(steam.find_libraries(state.steam_root))
        installed = bool(found)
        up = crosshairx.running() if installed else False

        choice = crosshairx.decide(hide, installed, up, starting and installed)

        if not state.cs2_install:
            return {**choice, "written": "", "error": "CS2's install was not found"}

        root = steam.cfg_dir(state.cs2_install)
        target = root / state.cfg_folder / crosshairx.CFG_NAME
        session = backup.BackupSession(note="play: crosshair")
        emit.write_text_file(
            target, crosshairx.render_cfg(choice["value"], choice["why"]), session)
        linked = emit.ensure_exec_line(
            root / state.cfg_folder / "autoexec.vcfg",
            f"{state.cfg_folder}/{crosshairx.CFG_NAME}", session,
            title="Crosshair, from the Crosshair X switch (cs2-autoconfig)",
            shout="CROSSHAIR Setting",
        )
        return {**choice, "written": str(target), "linked": linked, "error": ""}
    except Exception as exc:
        return {"hidden": False, "value": "", "warning": "", "written": "",
                "error": f"could not set the crosshair for this launch: {exc}"}


def _play_stop(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    close_game = bool(body.get("close_game"))
    force = bool(body.get("force", True))

    if state.launch is None or not state.launch.active:
        # The watcher can be gone while the game is still up, so closing has to
        # work independently of whether we are still watching.
        if close_game:
            found = window.find_game_window("cs2.exe")
            if found is None:
                return {"ok": False, "error": "CS2 does not appear to be running"}
            return {"ok": True, "closed": window.close_process_window(found.hwnd, force=force)}
        return {"ok": False, "error": "nothing is running"}

    return {"ok": True, "closed": state.launch.stop(close_game=close_game, force=force)}


def _cs2_mode(state: State, account: Optional[str]) -> str:
    """How CS2 is set to run at the moment. Read-only; "" if unreadable."""
    from . import launcher

    try:
        return launcher.current_mode(state.user_for(account))
    except Exception:
        return ""


def _active_account(state: State) -> Optional[str]:
    """Which account this window is showing.

    An explicit choice wins -- somebody looking at another account's setup
    should not have it swapped out from under them -- and otherwise it follows
    whichever account Steam is signed in to.
    """
    from . import whoami
    from .cli import load_prefs

    state.refresh()
    if state.steam_root is None:
        return None
    known = [u.account_id for u in state.users]
    chosen = str(load_prefs().get("ui", {}).get("pinned_account") or "")
    if chosen and chosen in known:
        return chosen
    found, _how = whoami.current(state.steam_root, known)
    return found


def _profile(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Who this window is configuring, and who else it could be.

    Read-only. The list is every account on this machine that owns CS2, so the
    page can offer a switch without another round trip.
    """
    from . import whoami
    from .cli import load_prefs, save_prefs

    state.refresh()
    if state.steam_root is None:
        return {"ok": True, "account": None, "accounts": [],
                "how": "", "steam": False}

    known = [u.account_id for u in state.users]
    records = whoami.login_records(state.steam_root)
    signed_in, how = whoami.current(state.steam_root, known)

    prefs = load_prefs()
    chosen = str(prefs.get("ui", {}).get("pinned_account") or "")
    active = chosen if chosen in known else signed_in

    # A first run has one account's settings sitting in the shared half.
    # Moving them records nothing about what to show: that still follows Steam.
    if profiles.migrate(prefs, active):
        save_prefs(prefs)

    listed = []
    for user in state.users:
        info = records.get(user.account_id, {})
        listed.append({
            "account": user.account_id,
            "name": info.get("persona") or user.persona or user.account_id,
            "login": info.get("account_name") or "",
            "active": user.account_id == active,
            "signed_in": user.account_id == signed_in,
            # The URL only, not the bytes: the page asks for it if it shows it.
            "picture": f"/avatar/{user.account_id}.png" if user.avatar else "",
        })

    return {"ok": True, "account": active, "accounts": listed,
            "how": how if active == signed_in else "chosen here",
            "following": not chosen, "steam": True}


def _profile_use(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Look at a particular account, or go back to following Steam."""
    from .cli import load_prefs, save_prefs

    state.refresh()
    known = [u.account_id for u in state.users]
    wanted = str(body.get("account") or "")

    prefs = load_prefs()
    prefs.setdefault("ui", {})
    if body.get("follow") or not wanted:
        prefs["ui"].pop("pinned_account", None)
    elif wanted in known:
        prefs["ui"]["pinned_account"] = wanted
    else:
        return {"ok": False, "error": f"no CS2 account here with id {wanted}"}
    save_prefs(prefs)

    # The folder, the scan and the watcher all belonged to the account before.
    state.cfg_scan = None
    state.ingame = None
    return _profile(state, {})


def _save_prefs(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Remember what the user chose, so the next run starts where they left off."""
    from .cli import load_prefs, save_prefs

    prefs = load_prefs()
    prefs.setdefault("ui", {})
    # Which account these belong to, so one account's folder is never handed
    # to another. See cs2cfg/profiles.py for the split.
    account = _active_account(_state)
    # An allowlist rather than a blind update, so the page cannot write
    # arbitrary keys into the config file. Anything the UI remembers has to be
    # named here too, or it is silently dropped.
    allowed = (
        "intent", "target_fps", "account", "write_video", "write_cfg",
        "write_launch", "link_autoexec", "stretch_mode", "patch_video",
        "cfg_folder", "tab", "favourites", "mouse_shape", "kb_layout", "kb_shown", "kb_focus", "kb_profile_icons",
        "update_auto_download", "update_skip", "rail_width", "pinned_account",
        # Named setups are written through their own endpoint, but the page
        # also sends them back with everything else when preferences are
        # remembered; unlisted, they would be dropped on the next save.
        "setups", "setup_live",
        # Same reasoning: companions are added and removed through their own
        # endpoint, but still echoed back on every save.
        "companions",
        # Whether Crosshair X draws the crosshair instead of the game. Per
        # account, because it changes what the generated config writes.
        "hide_crosshair", "crosshairx_launch",
        # Which of the five looks the window wears.
        "theme",
        # Which half of the machine the detail budget is spent on.
        "load_bias",
        # Whether Windows' own per-application graphics settings are kept in
        # step with each launch.
        "win_graphics_auto",
        # Which demo is on the key, and which key it is on.
        "demo_pick", "demo_key", "demo_once",
        # The FACEIT account whose matches are being followed.
        "faceit_nick", "faceit_id",
        # Liquid glass rebuild: Simple or Advanced view, and the click /
        # typing / launch sounds with their volume.
        "ui_mode", "ui_sounds", "ui_sound_typing", "ui_sound_launch",
        "ui_sound_volume",
    )
    changes = {key: body[key] for key in allowed if key in body}
    profiles.remember(prefs, account, changes)
    save_prefs(prefs)
    return {"ok": True, "saved": profiles.ui_for(prefs, account)}


def _history(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import telemetry

    sessions = telemetry.load_sessions(int(body.get("limit") or 25))
    return {"ok": True, "sessions": sessions, "summary": telemetry.summarise(sessions)}


def _overlay_tools(state, body):
    from .overlay.tools import listing
    return listing(state)


def _overlay_tool(state, body):
    from .overlay.tools import dispatch
    return dispatch(state, body)


def _overlay(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    return {"ok": True, **state.overlay.snapshot(int(body.get("seconds") or 600))}


def _overlay_panel(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    panel = state.overlay.panel
    if panel is None:
        return {"ok": False, "error": "Panel requires the desktop app"}
    action = str(body.get("action") or "poll")
    if action == "region-close":
        panel.regions.close()
        return {"ok": True}
    if action == "close":
        panel.hide()
        return {"ok": True}
    if action in ("keyboard", "setup"):
        navigate = getattr(panel, action)
        if panel.visible and navigate:
            panel.hide(restore=False)
            navigate()
        return {"ok": True}
    return {"ok": True, **panel.data(action, body.get("code"))}


def _overlay_settings(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from .cli import load_prefs, save_prefs
    from .overlay import settings

    prefs = load_prefs()
    current = settings.read(prefs.get("ui"))
    wanted = settings.read({**current, **{k: body[k] for k in settings.DEFAULTS if k in body}},
                           strict=True)
    profiles.remember(prefs, None, wanted)
    save_prefs(prefs)
    state.overlay.configure(wanted)
    _overlay_keep_sound(state)
    return _overlay(state, {})


def _overlay_keep_sound(state: State) -> str:
    """With the overlay on, CS2 keeps playing sound while the panel is open."""
    from .overlay import gamesound

    try:
        if not state.overlay._settings.get("overlay_enabled"):
            return "off"
        user = state.user_for(_active_account(state))
        path = user.video_cfg.parent / "cs2_user_convars_0_slot0.vcfg"
        running = steam.cs2_running()
        if not running and path.is_file():
            session = backup.BackupSession(note="overlay: game sound while panel is open")
            text = path.read_bytes().decode("utf-8", errors="replace")
            if gamesound.updated(text) is not None:
                session.add(path)
        return gamesound.keep_on(path, game_running=running)
    except Exception:
        return "missing"


def _rgb(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Keyboard/mouse lighting: the setting, and which lighting APIs are live."""
    return {"ok": True, **state.rgb.status()}


def _rgb_settings(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Change the lighting setting, remember it, and apply it now."""
    from .cli import load_prefs, save_prefs
    from .rgb import DEFAULTS, read_settings

    prefs = load_prefs()
    current = read_settings(prefs.get("ui"))
    try:
        wanted = read_settings({**current, **{k: body[k] for k in DEFAULTS if k in body}},
                               strict=True)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    profiles.remember(prefs, None, wanted)
    save_prefs(prefs)
    state.rgb.configure(wanted)
    # Switched on before the keyboard tab was ever opened: read the board now
    # rather than waiting for somebody to look at it.
    if wanted["rgb_enabled"] and not state.rgb.status()["has_board"]:
        try:
            if getattr(state, "cfg_scan", None) is not None:
                _cfg_keys(state, {})
        except Exception:
            pass
    return _rgb(state, {})


def _mouse(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The mice plugged in, what each uses now, and what the player chose."""
    from .cli import load_prefs
    from .mouse import read_settings

    state.mouse.find()
    return {"ok": True, **state.mouse.status(read_settings(load_prefs().get("ui")))}


def _mouse_settings(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Choose a mouse speed / polling rate, remember it, put it on the mouse.

    0 means "leave the mouse as it is". The choice syncs with the player's
    cloud copy, so the next PC they sign in on sets its mouse the same way.
    """
    from .cli import load_prefs, save_prefs
    from .mouse import DEFAULTS, read_settings

    prefs = load_prefs()
    current = read_settings(prefs.get("ui"))
    try:
        wanted = read_settings({**current, **{k: body[k] for k in DEFAULTS if k in body}},
                               strict=True)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    profiles.remember(prefs, None, wanted)
    save_prefs(prefs)
    # Only what was just picked goes to the mouse, so picking a polling rate
    # doesn't undo a speed the player set with the button on the mouse.
    state.mouse.apply({k: (wanted[k] if k in body else 0) for k in DEFAULTS})
    return {"ok": True, **state.mouse.status(wanted)}


def _cfg_scan(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Scan a config folder and return structure, dependencies and diagnostics."""
    from . import cfgformat, cfgscan
    from .cfglang import Severity

    folder = Path(str(body.get("folder") or "")).expanduser()
    if not folder.is_dir():
        return {"ok": False, "error": f"not a folder: {folder}"}

    result = cfgscan.scan(folder)
    rewired = cfgscan.rewire_restored_profiles(result)
    if rewired:
        session = backup.BackupSession(note="turn back on keys of restored profiles")
        for relative, text in rewired:
            config = next(c for c in result.files.values() if c.relative == relative)
            session.add(config.path)
            cfglang.write_config_text(config.path, text, config.document.encoding)
        backup.prune()
        result = cfgscan.scan(folder)
    state.cfg_scan = result

    files = []
    for key in sorted(result.files):
        config = result.files[key]
        polish = None
        if config.is_commands:
            text = config.path.read_bytes().decode(
                config.document.encoding, errors="replace")
            outcome = cfgformat.polish(text, config.relative)
            polish = {
                "changed": outcome.changed,
                "safe": outcome.safe,
                "skipped_reason": outcome.skipped_reason,
                "lines_touched": outcome.stats()["lines_touched"] if outcome.safe else 0,
                "diff": outcome.diff if outcome.changed else "",
            }
        files.append({
            "relative": config.relative,
            "role": config.role,
            "order": config.exec_order,
            "generated_by": config.generated_by,
            "is_commands": config.is_commands,
            "lines": len(config.document.lines),
            "polish": polish,
        })

    aliases = []
    for lname in sorted(result.aliases):
        effective = result.effective_alias(lname)
        if effective is None:
            continue
        defs = result.aliases[lname]
        aliases.append({
            "name": effective.name,
            "body": effective.body,
            "file": effective.file,
            "line": effective.line,
            "definitions": len(defs),
            "commands": [c.name for c in effective.commands if c.name],
        })

    binds = []
    for key, defs in sorted(result.binds.items()):
        winner = max(defs, key=lambda d: d.order)
        binds.append({
            "key": winner.key,
            "body": winner.body,
            "file": winner.file,
            "line": winner.line,
            "comment": winner.comment,
            "count": len(defs),
            "identical": len({d.body for d in defs}) == 1,
            "all": [{"file": d.file, "line": d.line, "body": d.body} for d in defs],
        })

    overrides = []
    for name, defs in result.overridden_settings():
        overrides.append({
            "name": name,
            "effective": defs[-1].value,
            "effective_file": defs[-1].file,
            "sources": [
                {"file": d.file, "line": d.line, "value": d.value, "wins": d is defs[-1]}
                for d in defs
            ],
        })

    return {
        "ok": True,
        "root": str(result.root),
        "cfg_root": str(result.cfg_root),
        "entry_points": result.entry_points,
        "exec_chain": [{"file": f, "depth": d} for f, d in result.exec_chain],
        "files": files,
        "aliases": aliases,
        "binds": binds,
        "overrides": overrides,
        "counts": {
            "aliases": len(result.aliases),
            "binds": len(result.binds),
            "settings": len(result.settings),
        },
        "issues": [
            {"code": i.code, "severity": i.severity.value, "message": i.message,
             "detail": i.detail, "file": i.file, "line": i.line}
            for i in result.issues
        ],
    }


def _cfg_polish_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write selected formatting changes, backing the files up first."""
    from . import cfgformat

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a folder first"}

    wanted = set(body.get("files") or [])
    if not wanted:
        return {"ok": False, "error": "no files selected"}

    session = backup.BackupSession(note="cfg polish (web)")
    written, skipped = [], []
    for config in result.files.values():
        if config.relative not in wanted or not config.is_commands:
            continue
        text = config.path.read_bytes().decode(
            config.document.encoding, errors="replace")
        outcome = cfgformat.polish(text, config.relative)
        if not outcome.safe or not outcome.changed:
            skipped.append({"file": config.relative,
                            "reason": outcome.skipped_reason or "nothing to change"})
            continue
        session.add(config.path)
        cfglang.write_config_text(config.path, outcome.formatted, config.document.encoding)
        written.append(config.relative)

    backup.prune()
    return {"ok": True, "written": written, "skipped": skipped,
            "backup": None if session.empty else session.stamp}


def _cfg_rename_preview(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cfgedit

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a folder first"}

    try:
        plan = cfgedit.plan_rename(
            result,
            str(body.get("old_name") or ""),
            str(body.get("new_name") or ""),
            include_family=bool(body.get("include_family", True)),
        )
    except cfgedit.EditError as exc:
        return {"ok": False, "error": str(exc)}

    def pack(edits):
        return [
            {"file": e.file, "line": e.line, "before": e.before, "after": e.after,
             "kind": e.kind, "description": e.description}
            for e in edits
        ]

    return {
        "ok": True,
        "old_name": plan.old_name,
        "new_name": plan.new_name,
        "family": [{"from": a, "to": b} for a, b in plan.family],
        "edits": pack(plan.edits),
        "wording": pack(plan.wording_edits),
        "issues": [
            {"code": i.code, "severity": i.severity.value,
             "message": i.message, "detail": i.detail}
            for i in plan.issues
        ],
        "blocked": any(i.severity.value == "error" for i in plan.issues),
        "summary": plan.summary(),
    }


def _cfg_rename_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cfgedit

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a folder first"}

    try:
        plan = cfgedit.plan_rename(
            result,
            str(body.get("old_name") or ""),
            str(body.get("new_name") or ""),
            include_family=bool(body.get("include_family", True)),
        )
    except cfgedit.EditError as exc:
        return {"ok": False, "error": str(exc)}

    if any(i.severity.value == "error" for i in plan.issues):
        return {"ok": False, "error": "the rename has blocking problems; resolve them first"}

    edits = list(plan.edits)
    if body.get("include_wording"):
        for edit in plan.wording_edits:
            edit.selected = True
        edits += plan.wording_edits

    try:
        updates = cfgedit.apply_edits(result, edits)
    except cfgedit.EditError as exc:
        return {"ok": False, "error": str(exc)}

    session = backup.BackupSession(note=f"cfg rename {plan.old_name} -> {plan.new_name}")
    written = []
    for relative, text in updates.items():
        config = next(c for c in result.files.values() if c.relative == relative)
        session.add(config.path)
        cfglang.write_config_text(config.path, text, config.document.encoding)
        written.append(relative)

    backup.prune()
    return {"ok": True, "written": written,
            "backup": None if session.empty else session.stamp}


def _cfg_behaviour_preview(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cfgedit

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a folder first"}

    try:
        change = cfgedit.plan_behaviour_change(
            result, str(body.get("alias") or ""), str(body.get("body") or "")
        )
    except cfgedit.EditError as exc:
        return {"ok": False, "error": str(exc)}

    return {
        "ok": True,
        "alias": change.alias,
        "file": change.file,
        "line": change.line,
        "before_body": change.before_body,
        "after_body": change.after_body,
        "before_commands": change.before_commands,
        "after_commands": change.after_commands,
        "added": change.added,
        "removed": change.removed,
        "explanation": change.explain(),
        "valid": change.valid,
        "issues": [
            {"code": i.code, "severity": i.severity.value,
             "message": i.message, "detail": i.detail}
            for i in change.issues
        ],
    }


def _environment(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    from . import desktop

    return {"ok": True, **desktop.describe_environment()}


def _cfg_suggest(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Folders worth scanning, so the common case needs no typing at all."""
    from . import cfgscan
    from .cli import load_prefs

    remembered = load_prefs().get("ui", {}).get("cfg_folder")
    extra = [Path(remembered)] if remembered else []
    found = cfgscan.suggest_folders(extra)
    return {"ok": True, "suggestions": [
        {"path": f.path, "label": f.label, "files": f.file_count,
         "reason": f.reason, "is_cfg_root": f.is_cfg_root}
        for f in found
    ], "remembered": remembered}


def _cfg_source(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """What the user pointed at, and what is in the folder it resolves to.

    Read-only. A file names the folder it sits in and is kept as the entry
    point, because a config is almost never one file.
    """
    from . import cfgsource

    found = cfgsource.resolve(str(body.get("path") or ""))
    files = cfgsource.survey(Path(found["folder"])) if found["folder"] else []
    return {"ok": True, **found, "files": files,
            "convertible": [f["name"] for f in files if f["convertible"]]}


def _cfg_convert(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Copy a console-script .cfg to .vcfg, keeping the original.

    Only ever reached because the user pressed the button, and only ever a
    copy: nothing they had is removed, so a conversion that turns out wrong
    costs nothing.
    """
    from . import cfgsource

    folder = Path(str(body.get("folder") or "").strip())
    name = str(body.get("name") or "").strip()
    if not name or not folder.is_dir():
        return {"ok": False, "error": "no file given"}

    source = folder / name
    # Resolved and compared, so a name that climbs out with .. cannot reach
    # past the collection the user chose. Subfolders are fine -- that is where
    # scripts and binds live -- anything above the folder is not.
    try:
        root = folder.resolve()
        inside = root == source.resolve() or root in source.resolve().parents
    except OSError:
        inside = False
    if not inside or not source.is_file():
        return {"ok": False, "error": f"{name} is not a file in that folder"}

    try:
        made = cfgsource.convert(source, overwrite=bool(body.get("overwrite")))
    except (ValueError, FileExistsError, OSError) as exc:
        return {"ok": False, "error": str(exc)}

    # A file nothing execs never runs. The autoexec is the one file that does
    # not need an exec line of its own -- it is the entry point -- so it is
    # only wired up for everything else.
    wiring = {"changed": False, "action": "it is the entry point itself"}
    if made.stem.lower() != "autoexec":
        autoexec = _autoexec_for(folder)
        if autoexec is None:
            wiring = {"changed": False,
                      "action": "no autoexec found, so nothing execs it yet"}
        else:
            try:
                wiring = cfgsource.ensure_exec(
                    autoexec, _cfg_root_for(folder), made, replaced=source)
            except OSError as exc:
                wiring = {"changed": False, "action": f"could not edit the "
                                                      f"autoexec: {exc}"}

    return {"ok": True, "from": source.name, "to": made.name,
            "kept": source.name, "wiring": wiring,
            "files": cfgsource.survey(folder)}


def _autoexec_for(folder: Path):
    """The autoexec governing this folder, looking upwards if need be.

    A collection is usually a folder of parts with one autoexec at its root,
    so a file in tools/ is exec'd from the autoexec one level up.
    """
    from . import cfgsource

    here = Path(folder).resolve()
    for candidate in (here, *here.parents):
        for suffix in cfgsource.CONFIG_SUFFIXES:
            found = candidate / ("autoexec" + suffix)
            if found.is_file():
                return found
        # Do not wander past the game's own cfg directory.
        if candidate.name.lower() == "cfg":
            break
    return None


def _cfg_root_for(folder: Path) -> Path:
    """The cfg directory exec paths are written relative to."""
    here = Path(folder).resolve()
    for candidate in (here, *here.parents):
        if candidate.name.lower() == "cfg":
            return candidate
    return here.parent


def _cfg_browse(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Open the native picker, for a folder or for a single file.

    Both are the ordinary Explorer window -- search, Quick access, address bar
    -- rather than the old tree. A chosen file is resolved to its folder here,
    so the caller gets the same shape either way.
    """
    from . import cfgscan, cfgsource

    initial = str(body.get("initial") or "")
    if str(body.get("kind") or "folder").lower() == "file":
        chosen = cfgscan.browse_for_file(initial)
    else:
        chosen = cfgscan.browse_for_folder(initial)

    if not chosen:
        return {"ok": True, "cancelled": True, "path": None}

    found = cfgsource.resolve(chosen)
    folder = found["folder"] or chosen
    return {"ok": True, "cancelled": False, "path": folder,
            "picked": chosen, "entry": found["entry"],
            "note": found["error"],
            "files": cfgsource.survey(Path(folder)) if found["folder"] else [],
            "info": cfgscan.describe_folder(Path(folder))}


def _cfg_check(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cfgscan

    folder = str(body.get("folder") or "").strip()
    if not folder:
        return {"ok": True, "info": {"exists": False, "is_dir": False,
                                     "file_count": 0, "message": ""}}
    return {"ok": True, "info": cfgscan.describe_folder(Path(folder))}


def _game_convars(folder: Path) -> Tuple[Dict[str, str], float]:
    """What CS2's own settings menu saved, and when it last saved it."""
    from . import gamewatch

    values: Dict[str, str] = {}
    newest = 0.0
    for name in ("cs2_machine_convars.vcfg", "cs2_user_convars_0_slot0.vcfg"):
        path = Path(folder) / name
        found = gamewatch._read_map(path, ("config", "convars"))
        if not found:
            continue
        values.update({str(k): str(v) for k, v in found.items()})
        try:
            newest = max(newest, path.stat().st_mtime)
        except OSError:
            pass
    return values, newest


def _adopt_game_values(state: State, result, game_values: Dict[str, str],
                       game_mtime: float):
    """Write menu changes the game saved back into the config that sets them.

    Otherwise the config puts the old value back at the next launch, and a
    brightness changed in the game's menu never sticks.
    """
    from . import cfgscan

    adopted: List[Dict[str, str]] = []
    session = backup.BackupSession(note="picked up CS2 menu changes")
    for name, value, definition in cfgscan.game_overrides(result, game_values, game_mtime):
        if name.lower() == "r_fullscreen_gamma":
            # Brightness is only ever saved when the player says yes to the
            # offer (see brightness.py), never picked up silently.
            continue
        try:
            target, text = cfgscan.write_setting(result, name, value,
                                                 definition.file, definition.line)
            config = next(c for c in result.files.values() if c.relative == target)
            session.add(config.path)
            cfglang.write_config_text(config.path, text, config.document.encoding)
        except (ValueError, StopIteration, OSError):
            continue
        adopted.append({"name": name, "from": definition.value, "to": value, "file": target})
        result = cfgscan.scan(result.root, result.cfg_root)
        state.cfg_scan = result
    return result, adopted


def _cfg_settings(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """The CS2-style settings view, merging config convars and cs2_video.txt."""
    from . import cfgscan

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    video_values: Dict[str, str] = {}
    game_values: Dict[str, str] = {}
    video_path = None
    adopted: List[Dict[str, str]] = []
    try:
        state.refresh()
        user = state.user_for(body.get("account"))
        video_values = steam.read_video_cfg(user)
        video_path = str(user.video_cfg)
        game_values, game_mtime = _game_convars(user.video_cfg.parent)
        if game_values and not steam.cs2_running_recent():
            result, adopted = _adopt_game_values(state, result, game_values, game_mtime)
    except steam.SteamError:
        pass

    views, sections = cfgscan.settings_view(result, video_values, game_values)
    return {
        "ok": True,
        "adopted": adopted,
        "sections": sections,
        "recommended": cfgscan.recommended_settings(),
        "video_path": video_path,
        "default_target": cfgscan.default_target(result),
        "settings": [
            {
                "name": v.name, "value": v.value, "label": v.label,
                "group": v.category,
                "subgroup": v.spec.get("subgroup"),
                "control": v.control,
                "source": v.spec.get("source", "cfg"),
                "file": v.file, "line": v.line, "comment": v.comment,
                "spec": v.spec, "sources": v.sources,
                "overridden": v.overridden, "profile_only": v.profile_only,
                "ambiguous": v.ambiguous, "unset": v.unset, "note": v.note,
            }
            for v in views
        ],
    }


def _cfg_settings_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write changed settings back to whichever file each one lives in."""
    from . import cfgscan

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    changes = body.get("changes") or []
    if not changes:
        return {"ok": False, "error": "nothing to change"}

    cfg_changes = [c for c in changes if c.get("source") != "video"]
    video_changes = {str(c["name"]): c["value"] for c in changes if c.get("source") == "video"}

    session = backup.BackupSession(note="cs2 settings (web)")
    applied, files = [], []

    # Config convars: build every file's new text first, so one bad entry
    # cannot leave the collection half written.
    pending: Dict[str, str] = {}
    try:
        for change in cfg_changes:
            name = str(change.get("name") or "")
            value = str(change.get("value") or "")
            # Decide from the scan, not from what the page believed. A page
            # holding a stale view would otherwise append a second copy of a
            # setting that already exists, and every later edit would stack
            # another line instead of changing the value.
            if result.settings.get(name.lower()):
                target, text = cfgscan.write_setting(
                    result, name, value, change.get("file"), change.get("line"))
            else:
                target, text = cfgscan.append_setting(result, name, value)
            if target in pending:
                # A second change to the same file has to build on the first,
                # so flush what we have. Back it up first: after this write the
                # file on disk is no longer the original, and the session
                # records each path only once.
                config = next(c for c in result.files.values() if c.relative == target)
                session.add(config.path)
                cfglang.write_config_text(config.path, pending[target], config.document.encoding)
                result = cfgscan.scan(result.root, result.cfg_root)
                state.cfg_scan = result
                if result.settings.get(name.lower()):
                    target, text = cfgscan.write_setting(result, name, value)
                else:
                    target, text = cfgscan.append_setting(result, name, value)
            pending[target] = text
            applied.append({"name": name, "value": value, "file": target})
    except (ValueError, StopIteration) as exc:
        return {"ok": False, "error": str(exc)}

    for relative, text in pending.items():
        config = next(c for c in result.files.values() if c.relative == relative)
        session.add(config.path)
        cfglang.write_config_text(config.path, text, config.document.encoding)
        files.append(relative)

    # Video settings live in Steam's userdata, not the config folder.
    if video_changes:
        try:
            state.refresh()
            user = state.user_for(body.get("account"))
            diff = steam.write_video_cfg(
                user, {k: int(v) if str(v).lstrip("-").isdigit() else v
                       for k, v in video_changes.items()}, session)
            for key in diff:
                applied.append({"name": key, "value": str(video_changes[key]),
                                "file": "cs2_video.txt"})
            if diff:
                files.append("cs2_video.txt")
        except steam.SteamError as exc:
            return {"ok": False, "error": f"video settings: {exc}"}

    # Re-scan so the next request sees what was just written. Without this a
    # newly added setting still looks unset and gets appended all over again.
    if files:
        state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    backup.prune()
    return {"ok": True, "applied": applied, "files": sorted(set(files)),
            "backup": None if session.empty else session.stamp}


def _apply_keys(result) -> List[str]:
    """The keys that bring app changes into a running game, as players read them."""
    from . import applynow

    return applynow.key_labels(result)


def _apply_now_status(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: whether an apply key is set, and which one."""
    from . import applynow

    result = _rescan(state)
    if result is None:
        return {"ok": True, "ready": False, "needs_folder": True}
    return {"ok": True, **applynow.status(result)}


def _apply_now_key(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Set (or change) the key that applies every app change in game.

    Writes the bind into the startup config and the apply file next to it in
    one go, so the very next launch already has both. A key the player's own
    configs already use is refused unless they confirm, same as any bind.
    """
    from . import applynow, cfgscan, keys

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "Pick your config folder on the Configs page first."}

    code = str(body.get("code") or "")
    binding = keys.from_code(code)
    if not binding:
        return {"ok": False, "error": _not_bindable(code)}

    taken = applynow.key_taken(result, binding)
    if taken and not body.get("force"):
        return {"ok": False, "needs_confirm": True, "taken": [taken],
                "error": f"{keys.label(binding)} already runs {taken['runs']}"}

    try:
        path, text = applynow.set_key_text(result, binding)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)[:1].upper() + str(exc)[1:] + "."}

    session = backup.BackupSession(note="apply-changes key (web)")
    session.add(path)
    cfglang.write_config_text(path, text, "utf-8")
    backup.prune()

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    applynow.refresh(state.cfg_scan)
    return {"ok": True, **applynow.status(state.cfg_scan),
            "backup": None if session.empty else session.stamp}


def _apply_script_state(result, cfgscan, keys) -> Optional[Dict[str, Any]]:
    """What already reloads the startup chain on a key, app-written or not.

    Checked the same way on a plain status read and before installing, so the
    two never disagree about whether something is already there.
    """
    existing = cfgscan.existing_apply_script(result)
    if existing:
        return {"already_installed": True, "detected": True,
                "alias": existing["alias"], "file": existing["file"],
                "line": existing["line"], "bound_to": existing["bound_to"],
                "bound_labels": [keys.label(b) for b in existing["bound_to"]]}

    if result.aliases.get(cfgscan.APPLY_SCRIPT_ALIAS):
        bound = sorted({
            key for key, entries in result.binds.items() for b in entries
            if (b.body or "").strip().strip(chr(34)).lower() == cfgscan.APPLY_SCRIPT_ALIAS
        })
        return {"already_installed": True, "detected": False,
                "alias": cfgscan.APPLY_SCRIPT_ALIAS, "bound_to": bound,
                "bound_labels": [keys.label(b) for b in bound]}

    return None


def _cfg_apply_script_status(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: what already reloads the startup chain on a key, if anything.

    Called whenever the Recommended page is shown, so it never writes --
    only the explicit install click below does that.
    """
    from . import cfgscan, keys

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    found = _apply_script_state(result, cfgscan, keys)
    return {"ok": True, **(found or {"already_installed": False})}


def _cfg_apply_script_install(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """One-time: add the alias that reloads the startup chain on a key press.

    Only ever runs from an explicit click -- this is the one script the app
    itself writes rather than reads, so it never happens as a side effect of
    opening a tab. A config that already has something doing this -- its own
    alias, or a prior install -- is left alone rather than getting a second,
    redundant one.
    """
    from . import cfgscan, keys

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    found = _apply_script_state(result, cfgscan, keys)
    if found:
        return {"ok": True, **found}

    try:
        target, text = cfgscan.append_apply_script(result)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}

    config = next(c for c in result.files.values() if c.relative == target)
    session = backup.BackupSession(note="live-apply script (web)")
    session.add(config.path)
    cfglang.write_config_text(config.path, text, config.document.encoding)
    backup.prune()

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return {"ok": True, "already_installed": False, "detected": False,
            "alias": cfgscan.APPLY_SCRIPT_ALIAS, "bound_to": [],
            "file": target, "backup": None if session.empty else session.stamp}


def _layout_view(result, pins: Dict[str, Any], keys,
                 hidden: Optional[set] = None) -> List[Dict[str, Any]]:
    """Each detected profile, its overridable keys, and which are pinned."""
    from . import cfgscan

    hidden = hidden or set()
    out = []
    for profile in cfgscan.layout_profiles(result):
        if profile["file"] in hidden:
            continue
        pinned = set(pins.get(profile["file"], []))
        overrides = [{
            **o,
            "label": keys.label(o["key"]),
            "pinned": o["key"] in pinned or o["key"].lower() in pinned,
        } for o in profile["overrides"]]
        trigger = profile["trigger"]
        generated = cfgscan.layout_switch_path(profile["file"])
        wired = bool(trigger) and cfglang.normalise_exec_path(
            trigger["target_text"]) == cfglang.normalise_exec_path(generated)
        out.append({
            "file": profile["file"],
            "label": profile["label"],
            "overrides": overrides,
            "trigger_alias": trigger["alias"] if trigger else None,
            "wired": wired,
        })
    return out


def _cfg_layouts_status(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: every detected layout profile and its current pins."""
    from . import cfgscan, keys, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    pins = layouts.load_pins(result.root)
    hidden = set(layouts.load_registry(result.root)["hidden"])
    return {"ok": True, "profiles": _layout_view(result, pins, keys, hidden)}


def _cfg_layouts_pin(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Set which of one profile's overridden keys stay on their standard
    binding, and wire (or unwire) that profile's switch key accordingly.

    Only ever runs from an explicit save on the Keyboard tab. Writes nothing
    when the pins do not actually change what the switch key would load.
    """
    from . import cfgscan, keys, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    profile_file = str(body.get("file") or "")
    requested = [str(k) for k in (body.get("pinned") or [])]

    profiles = {p["file"]: p for p in cfgscan.layout_profiles(result)}
    profile = profiles.get(profile_file)
    if profile is None:
        return {"ok": False, "error": f"{profile_file} is not a detected layout profile"}

    valid_keys = {o["key"].lower(): o for o in profile["overrides"]}
    pinned_keys = sorted({k for k in requested if k.lower() in valid_keys},
                         key=str.lower)

    pins = layouts.save_pins(result.root, profile_file, pinned_keys)
    generated = cfgscan.layout_switch_path(profile_file)
    trigger = profile["trigger"]

    session = backup.BackupSession(note="layout profile pins (web)")
    wired = False
    note = ""

    if pinned_keys:
        pinned_bodies = {valid_keys[k.lower()]["key"]: valid_keys[k.lower()]["standard_body"]
                         for k in pinned_keys}
        text = cfgscan.layout_switch_text(profile_file, pinned_bodies)
        config = next((c for c in result.files.values() if c.relative == generated), None)
        target_path = (config.path if config is not None
                       else Path(result.cfg_root) / Path(generated))
        session.add(target_path)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        cfglang.write_config_text(target_path, text, "utf-8")

        if trigger and cfglang.normalise_exec_path(trigger["target_text"]) != \
                cfglang.normalise_exec_path(generated):
            alias_config = next((c for c in result.files.values()
                                 if c.relative == trigger["file"]), None)
            if alias_config is not None:
                session.add(alias_config.path)
                _, new_text = cfgscan.retarget_alias_exec(
                    result, trigger["file"], trigger["line"],
                    trigger["target_text"], generated)
                cfglang.write_config_text(alias_config.path, new_text,
                                          alias_config.document.encoding)
                wired = True
        elif trigger:
            wired = True
        else:
            note = (f"nothing in this collection execs {profile_file} on a key, "
                   f"so point that key at {generated} yourself")
    elif trigger and cfglang.normalise_exec_path(trigger["target_text"]) == \
            cfglang.normalise_exec_path(generated):
        # No pins left: point the switch key back at the profile directly.
        alias_config = next((c for c in result.files.values()
                             if c.relative == trigger["file"]), None)
        if alias_config is not None:
            session.add(alias_config.path)
            _, new_text = cfgscan.retarget_alias_exec(
                result, trigger["file"], trigger["line"],
                trigger["target_text"], profile_file)
            cfglang.write_config_text(alias_config.path, new_text,
                                      alias_config.document.encoding)

    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    fresh_pins = layouts.load_pins(result.root)
    fresh_hidden = set(layouts.load_registry(result.root)["hidden"])
    return {"ok": True, "note": note, "wired": wired,
            "profiles": _layout_view(state.cfg_scan, fresh_pins, keys, fresh_hidden)}


def _current_profile(result) -> Optional[str]:
    """The profile picked on the Keyboard tab, if it still exists."""
    from . import cfgscan, layouts

    current = layouts.load_current(result.root)
    if current and cfgscan.is_match_profile(result, current):
        return current
    return None


def _sync_active_layout(state: State, result=None) -> Optional[str]:
    """Write the file that puts the active profile's keys on at launch.

    Profiles are separate keyboards: switching never edits the default
    layout's own files, and a key changed while a profile is active only
    changes that profile. The autoexec runs this generated file last; for
    the default layout it is empty. Returns the backup stamp when anything
    was written, else None.
    """
    from . import cfgscan, emit, layouts

    result = result if result is not None else _rescan(state)
    if result is None:
        return None
    current = _current_profile(result)
    relative = cfgscan.active_layout_path(result)
    path = Path(result.cfg_root) / Path(relative)
    if current is None and not path.exists():
        return None           # never used profiles: leave the setup alone

    pins = layouts.load_pins(result.root).get(current or "", [])
    text = cfgscan.active_layout_text(result, current, pins)
    session = backup.BackupSession(note="keyboard profile file (web)")
    wrote = False
    try:
        old = path.read_text(encoding="utf-8")
    except OSError:
        old = None
    if old != text:
        session.add(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        cfglang.write_config_text(path, text, "utf-8")
        wrote = True
    if current is not None and result.entry_points:
        entry = next((c for c in result.files.values()
                      if c.relative == result.entry_points[0]), None)
        if entry is not None:
            said = emit.ensure_exec_line(entry.path, relative, session,
                                         title="Keyboard profile (cs2-autoconfig)",
                                         shout="KEYBOARD PROFILE")
            wrote = wrote or not said.startswith(("already", "autoexec not found"))
    backup.prune()
    if wrote:
        state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
        return session.stamp or "written"
    return None


def _cfg_layouts_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Switch to a profile: from now on the game gets that profile's keys,
    and only those.

    Profiles are separate keyboards. The default layout's files are not
    touched; a generated file run last at launch takes off every key the
    profile does not use and puts on the ones it does (see
    ``cfgscan.profile_layout``). Getting it into a running game takes the
    apply key, or a relaunch.
    """
    from . import cfgscan, keys, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    profile_file = str(body.get("file") or "")
    if not cfgscan.is_match_profile(result, profile_file):
        return {"ok": False, "error": f"'{profile_file}' is not a detected layout profile"}

    profiles = {p["file"]: p for p in cfgscan.match_profiles(result)}
    label = profiles[profile_file]["label"] if profile_file in profiles else profile_file
    pins = layouts.load_pins(result.root).get(profile_file, [])

    own = {k: b for k, b in cfgscan._profile_own_binds(result, profile_file).items()
           if (b.body or "").strip()}
    if not own:
        # Nothing on it yet. Switching would take every key away.
        return {"ok": True, "changed": False, "empty": True, "file": profile_file,
                "apply_keys": _apply_keys(result),
                "label": label, "applied": [], "skipped": []}

    was = _current_profile(result)
    layouts.save_current(result.root, profile_file)
    wrote = _sync_active_layout(state, result)
    if was == profile_file and not wrote:
        return {"ok": True, "changed": False, "empty": False, "file": profile_file,
                "apply_keys": _apply_keys(state.cfg_scan),
                "label": label, "applied": [], "skipped": []}

    final, _unbinds = cfgscan.profile_layout(state.cfg_scan, profile_file, pins)
    applied = [b.key for b in final.values() if b.file == profile_file]
    return {
        "ok": True, "changed": True, "empty": False, "file": profile_file, "label": label,
        "applied": [keys.label(k) for k in applied],
        "skipped": [keys.label(k) for k in pins],
        "backup": wrote if wrote and wrote != "written" else None,
        "apply_keys": _apply_keys(state.cfg_scan),
    }


def _cfg_layouts_default(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Go back to Default: your own keys, exactly as your config files have
    them.

    Switching no longer edits those files, so going back only empties the
    generated profile file. Keys an older version wrote into the default
    files when switching are still put back from the recorded originals.
    """
    from . import cfgscan, keys, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    was = _current_profile(result)
    layouts.save_current(result.root, None)

    baseline = layouts.load_baseline(result.root)
    applied, texts = cfgscan.apply_default_layout(result, baseline)
    session = backup.BackupSession(note="restore default layout (web)")
    for file, text in texts.items():
        config = next(c for c in result.files.values() if c.relative == file)
        session.add(config.path)
        cfglang.write_config_text(config.path, text, config.document.encoding)
    backup.prune()
    if texts:
        state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    wrote = _sync_active_layout(state, state.cfg_scan)

    if not applied and was is None and not wrote:
        ever = bool(any(baseline.values()) or
                    (Path(result.cfg_root) / cfgscan.active_layout_path(result)).exists())
        return {"ok": True, "changed": False, "empty": not ever, "applied": []}
    return {
        "ok": True, "changed": True,
        "applied": [keys.label(k) for k in applied],
        "backup": (None if session.empty else session.stamp) or
                  (wrote if wrote and wrote != "written" else None),
        "apply_keys": _apply_keys(state.cfg_scan),
    }


def _profile_selector_view(
    result, registry: Dict[str, List[str]],
    pins: Optional[Dict[str, List[str]]] = None,
    current: Optional[str] = None,
    defaults_table: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """Every match-profile file, for the Keyboard tab's switcher and its
    create/copy/delete list.

    Unlike ``_layout_view`` this includes a profile with nothing pinnable yet
    -- a brand new, still-blank one most of all.

    ``active`` is whichever file ``current`` names (see
    ``layouts.load_current``), not a guess from comparing binds: two
    profiles sharing the same overrides -- a copy and its source, most of
    all -- would otherwise both light up at once.

    ``missing_defaults`` is every stock CS2 bind (``defaults_table``, see
    ``_defaults_table``) this profile leaves untouched -- what a key keeps
    doing exactly as the standard layout already has it, once the profile is
    switched to, rather than something the profile set on purpose.
    """
    from . import cfgscan, keys

    hidden = set(registry["hidden"])
    created = set(registry["created"])
    pins = pins or {}
    defaults_table = defaults_table or {}
    out = []
    for profile in cfgscan.match_profiles(result):
        if profile["file"] in hidden:
            continue
        trigger = profile["trigger"]
        missing = cfgscan.profile_missing_defaults(
            result, profile["file"], defaults_table)
        for item in missing:
            item["label"] = keys.label(item["key"])
        out.append({
            "file": profile["file"],
            "label": profile["label"],
            "override_count": len(profile["overrides"]),
            "trigger_alias": trigger["alias"] if trigger else None,
            "app_created": profile["file"] in created,
            "active": profile["file"] == current,
            "missing_defaults": missing,
        })
    return out


def _defaults_table(state: State) -> Dict[str, str]:
    """CS2's own stock keybinds, read straight from the game install -- an
    empty mapping when the game cannot be found, which every caller treats
    as "nothing known to be missing" rather than an error."""
    from . import defaults as keydefaults

    state.refresh()
    return keydefaults.load(state.cs2_install)


def _cfg_layouts_profiles(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: every match-profile file, for the switcher and the
    create/copy/delete list."""
    from . import cfgscan, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    registry = layouts.load_registry(result.root)
    pins = layouts.load_pins(result.root)
    current = layouts.load_current(result.root)
    return {"ok": True,
            "profiles": _profile_selector_view(
                result, registry, pins, current, _defaults_table(state)),
            "default_active": current is None}


def _cfg_layouts_create(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Add a brand new, blank profile file.

    Always recorded as app-created, so it is eligible for a full delete later
    -- nothing hand-written is ever touched by this handler.
    """
    from . import cfgscan, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    name = str(body.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "give the profile a name"}

    # A new profile starts as an empty keyboard: every key the standard
    # layout binds is cleared, or set to CS2's own default when asked. A
    # blank file would leave every key on the old binds once switched to.
    start = str(body.get("start") or "empty")
    table = _defaults_table(state) if start == "defaults" else {}
    note = ""
    if start == "defaults" and not table:
        note = "CS2's default binds could not be found, so the profile starts empty"
    relative = cfgscan.new_profile_path(result, name)
    text = (cfgscan.profile_blank_text(name) if start == "blank"
            else cfgscan.profile_start_text(result, name, table))
    path = Path(result.cfg_root) / Path(relative)

    session = backup.BackupSession(note=f"new profile {relative} (web)")
    session.add(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    cfglang.write_config_text(path, text, "utf-8")
    backup.prune()

    layouts.mark_created(result.root, relative)
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    registry = layouts.load_registry(result.root)
    pins = layouts.load_pins(result.root)
    current = layouts.load_current(result.root)
    return {"ok": True, "file": relative, "note": note,
            "profiles": _profile_selector_view(
                state.cfg_scan, registry, pins, current, _defaults_table(state))}


def _cfg_layouts_copy(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Duplicate an existing profile's content into a new file.

    Always recorded as app-created, whatever the source was -- the copy is
    the app's own file from the moment it is written, and deleting it later
    never has to reach back and touch the file it was copied from.
    """
    from . import cfgscan, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    source_file = str(body.get("file") or "")
    name = str(body.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "give the copy a name"}
    if not cfgscan.is_match_profile(result, source_file):
        return {"ok": False, "error": f"{source_file} is not a detected layout profile"}

    source = next(c for c in result.files.values() if c.relative == source_file)
    relative = cfgscan.new_profile_path(result, name)
    text = source.path.read_bytes().decode(source.document.encoding, errors="replace")
    path = Path(result.cfg_root) / Path(relative)

    session = backup.BackupSession(note=f"copy profile {source_file} -> {relative} (web)")
    session.add(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    cfglang.write_config_text(path, text, "utf-8")
    backup.prune()

    layouts.mark_created(result.root, relative)
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    registry = layouts.load_registry(result.root)
    pins = layouts.load_pins(result.root)
    current = layouts.load_current(result.root)
    return {"ok": True, "file": relative,
            "profiles": _profile_selector_view(
                state.cfg_scan, registry, pins, current, _defaults_table(state))}


def _unwire_profile_key(result, trigger: Optional[Dict[str, Any]],
                        file: str, reason: str, session) -> None:
    """Disable the switch key for ``file``, if one was found, in place."""
    from . import cfgscan

    if not trigger:
        return
    alias_config = next((c for c in result.files.values()
                         if c.relative == trigger["file"]), None)
    if alias_config is None:
        return
    session.add(alias_config.path)
    _, new_text = cfgscan.disable_line(result, trigger["file"], trigger["line"], reason)
    cfglang.write_config_text(alias_config.path, new_text, alias_config.document.encoding)


def _remove_generated_wrapper(result, generated: str, session) -> None:
    """Delete a profile's generated ``.layout.vcfg`` switch file, if any."""
    config = next((c for c in result.files.values() if c.relative == generated), None)
    path = config.path if config is not None else Path(result.cfg_root) / Path(generated)
    session.add(path)
    if path.exists():
        path.unlink()


def _cfg_layouts_delete(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Permanently delete a profile file -- app-created or hand-written
    alike, the one way profiles are removed now that the tab bar's
    right-click menu is the only place that manages them. Always backed up
    first, so it can still be brought back from Backups.
    """
    from . import cfgscan, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    file = str(body.get("file") or "")
    profiles = {p["file"]: p for p in cfgscan.match_profiles(result)}
    profile = profiles.get(file)
    config = next((c for c in result.files.values() if c.relative == file), None)
    if profile is None or config is None:
        layouts.forget_profile(result.root, file)
        return {"ok": False, "error": f"{file} is no longer part of the scan"}

    generated = cfgscan.layout_switch_path(file)
    session = backup.BackupSession(note=f"delete profile {file} (web)")
    _unwire_profile_key(result, profile["trigger"], file,
                        f"profile {file} deleted", session)
    _remove_generated_wrapper(result, generated, session)
    session.add(config.path)
    config.path.unlink()
    backup.prune()

    layouts.forget_profile(result.root, file)
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    fresh_registry = layouts.load_registry(result.root)
    fresh_pins = layouts.load_pins(result.root)
    fresh_current = layouts.load_current(result.root)
    return {"ok": True, "file": file,
            "profiles": _profile_selector_view(
                state.cfg_scan, fresh_registry, fresh_pins, fresh_current,
                _defaults_table(state))}


def _cfg_layouts_remove(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Drop a profile from the list without touching its file.

    The only option for a hand-written profile, and a softer alternative to
    ``_cfg_layouts_delete`` for one the app created. Unwires its switch key
    and clears its pins; the profile's own file is left exactly as it was.
    """
    from . import cfgscan, layouts

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    file = str(body.get("file") or "")
    profiles = {p["file"]: p for p in cfgscan.match_profiles(result)}
    profile = profiles.get(file)
    if profile is None:
        return {"ok": False, "error": f"{file} is not a detected layout profile"}

    generated = cfgscan.layout_switch_path(file)
    session = backup.BackupSession(note=f"remove profile {file} from list (web)")
    _unwire_profile_key(result, profile["trigger"], file,
                        f"profile {file} removed from list", session)
    _remove_generated_wrapper(result, generated, session)
    backup.prune()

    layouts.hide_profile(result.root, file)
    layouts.save_pins(result.root, file, [])
    if layouts.load_current(result.root) == file:
        layouts.save_current(result.root, None)
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    fresh_registry = layouts.load_registry(result.root)
    fresh_pins = layouts.load_pins(result.root)
    fresh_current = layouts.load_current(result.root)
    return {"ok": True, "file": file,
            "profiles": _profile_selector_view(
                state.cfg_scan, fresh_registry, fresh_pins, fresh_current,
                _defaults_table(state))}


def _cfg_layouts_export(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Save a profile's own file to wherever the user picks -- a plain
    ``.vcfg``, exactly as it sits in the collection, so it can be handed to
    someone else or kept outside the app.
    """
    from . import cfgscan, picker

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    file = str(body.get("file") or "")
    profiles = {p["file"]: p for p in cfgscan.match_profiles(result)}
    profile = profiles.get(file)
    config = next((c for c in result.files.values() if c.relative == file), None)
    if profile is None or config is None:
        return {"ok": False, "error": f"{file} is not a detected layout profile"}

    where = str(body.get("path") or "").strip()
    if not where:
        where = picker.save_file(Path(file).name, "Export profile",
                                 picker.CONFIG_FILTER) or ""
    if not where:
        return {"ok": False, "declined": True, "error": "no file chosen"}

    try:
        Path(where).write_bytes(config.path.read_bytes())
    except OSError as exc:
        return {"ok": False, "error": f"could not write it: {exc}"}
    return {"ok": True, "file": file, "label": profile["label"], "path": where}


def _cfg_layouts_import(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Add a profile from a ``.vcfg`` file the user picks -- the import side
    of ``_cfg_layouts_export``. Always written as a brand new profile in this
    collection; it never overwrites one already here with the same name.
    """
    from . import cfgscan, layouts, picker

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    where = str(body.get("path") or "").strip()
    if not where:
        where = picker.pick_file("", "Choose a profile to import") or ""
    if not where:
        return {"ok": False, "declined": True, "error": "no file chosen"}

    source = Path(where)
    try:
        text = source.read_bytes().decode("utf-8", errors="replace")
    except OSError as exc:
        return {"ok": False, "error": f"could not read it: {exc}"}

    name = str(body.get("name") or "").strip() or source.stem.replace("_", " ").title()
    relative = cfgscan.new_profile_path(result, name)
    path = Path(result.cfg_root) / Path(relative)

    session = backup.BackupSession(note=f"import profile {relative} (web)")
    session.add(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    cfglang.write_config_text(path, text, "utf-8")
    backup.prune()

    layouts.mark_created(result.root, relative)
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    registry = layouts.load_registry(result.root)
    pins = layouts.load_pins(result.root)
    current = layouts.load_current(result.root)
    return {"ok": True, "file": relative,
            "profiles": _profile_selector_view(
                state.cfg_scan, registry, pins, current, _defaults_table(state))}


def _safe_cloud_relative(cfg_root: Path, relative: object) -> Optional[Path]:
    """A profile path read back from the cloud, if it is safe to write.

    The payload is this account's own data, but it still travelled over the
    network and back, so it is worth checking the same way any external input
    would be: a real relative ``.cfg``/``.vcfg`` path that resolves to
    somewhere inside ``cfg_root``, never an absolute path or a ``..`` that
    climbs out of it.
    """
    from . import cfgscan

    if not isinstance(relative, str) or not relative:
        return None
    if relative.startswith(("/", "\\")) or ":" in relative or "\\" in relative:
        return None
    if Path(relative).suffix.lower() not in cfgscan.CONFIG_SUFFIXES:
        return None
    if ".." in Path(relative).parts:
        return None

    cfg_root = Path(cfg_root).resolve()
    candidate = (cfg_root / Path(relative)).resolve()
    try:
        candidate.relative_to(cfg_root)
    except ValueError:
        return None
    return candidate


def _cfg_layouts_sync_push(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Upload this collection's profiles to the signed-in account's cloud
    storage, so another machine on the same account can pull the same set.

    Reads the cloud's existing blob first and only replaces this collection's
    own entry in it -- the Worker's ``/settings`` route replaces the whole
    thing on every PUT, and this machine may not be the only one keeping
    something there.
    """
    from . import cfgscan, cloud, layouts

    if not cloud.signed_in():
        return {"ok": False, "error": "sign in first"}

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    registry = layouts.load_registry(result.root)
    pins = layouts.load_pins(result.root)
    key = layouts.sync_key(result.root)

    files: Dict[str, str] = {}
    for profile in cfgscan.match_profiles(result):
        relative = profile["file"]
        if relative in registry["hidden"]:
            continue
        config = next(c for c in result.files.values() if c.relative == relative)
        files[relative] = config.path.read_bytes().decode(
            config.document.encoding, errors="replace")

    entry = {
        "updated_at": time.time(),
        "files": files,
        "created": sorted(set(registry["created"]) & set(files)),
        "pins": {f: keys for f, keys in pins.items() if f in files},
    }

    try:
        held = cloud.pull_settings()
    except cloud.CloudError as exc:
        return {"ok": False, "error": str(exc)}
    existing = (held.get("settings") or {}) if held.get("found") else {}
    collections = dict(existing.get("collections") or {})
    collections[key] = entry
    merged = {**existing, "schema": 1, "collections": collections}

    try:
        cloud.push_settings(merged)
    except cloud.CloudError as exc:
        return {"ok": False, "error": str(exc)}

    return {"ok": True, "collection": key, "files": sorted(files)}


def _cfg_layouts_sync_pull(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Download this collection's profiles from the cloud and write them here.

    Every write goes through a backup first, same as any other write this app
    makes, so pulling a stale or unwanted copy is never a one-way door.
    """
    from . import cfgscan, cloud, layouts

    if not cloud.signed_in():
        return {"ok": False, "error": "sign in first"}

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    key = layouts.sync_key(result.root)
    try:
        held = cloud.pull_settings()
    except cloud.CloudError as exc:
        return {"ok": False, "error": str(exc)}

    settings = (held.get("settings") or {}) if held.get("found") else {}
    entry = (settings.get("collections") or {}).get(key)
    if not entry:
        return {"ok": False,
                "error": f'nothing saved in the cloud yet for "{key}"'}

    files = entry.get("files") if isinstance(entry.get("files"), dict) else {}
    created = set(entry.get("created") or [])
    pins = entry.get("pins") if isinstance(entry.get("pins"), dict) else {}

    session = backup.BackupSession(note=f"pull profiles from cloud ({key}) (web)")
    written = []
    for relative, text in files.items():
        if not isinstance(text, str):
            continue
        path = _safe_cloud_relative(result.cfg_root, relative)
        if path is None:
            continue
        session.add(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        cfglang.write_config_text(path, text, "utf-8")
        written.append(relative)

    backup.prune()
    for relative in written:
        if relative in created:
            layouts.mark_created(result.root, relative)
        keys = pins.get(relative)
        if isinstance(keys, list):
            layouts.save_pins(result.root, relative, [str(k) for k in keys])

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    fresh_registry = layouts.load_registry(result.root)
    fresh_pins = layouts.load_pins(result.root)
    fresh_current = layouts.load_current(result.root)
    return {"ok": True, "collection": key, "files": sorted(written),
            "profiles": _profile_selector_view(
                state.cfg_scan, fresh_registry, fresh_pins, fresh_current,
                _defaults_table(state))}


def _rescan(state: State):
    """Re-read the collection from disk, or None if none has been chosen.

    The views below are meant to show what is on disk right now, so they read
    it rather than trusting what was in memory from an earlier request.
    """
    from . import cfgscan

    held = getattr(state, "cfg_scan", None)
    if held is None:
        return None
    try:
        state.cfg_scan = cfgscan.scan(held.root, held.cfg_root)
    except OSError:
        return held          # the folder went away; the old view beats an error
    return state.cfg_scan


def _cfg_tree(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The scanned folder as a tree, with what the scanner learned per file.

    Read-only. The scan already knows the load order, which files are reachable
    at startup, and where the problems are, so the browser can show that rather
    than a plain directory listing.
    """
    from . import cfgscan

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    startup = cfgscan.startup_chain(result)
    order = {name: i for i, (name, _depth) in enumerate(result.exec_chain)}
    errors: Dict[str, int] = {}
    warnings: Dict[str, int] = {}
    for issue in result.issues:
        bucket = errors if issue.severity.name == "ERROR" else warnings
        bucket[issue.file] = bucket.get(issue.file, 0) + 1

    files = []
    for config in result.files.values():
        rel = config.relative
        try:
            size = config.path.stat().st_size
        except OSError:
            size = 0
        files.append({
            "path": rel,
            "name": config.name,
            "dir": rel.rsplit("/", 1)[0] if "/" in rel else "",
            "lines": len(config.document.lines),
            "bytes": size,
            "commands": config.is_commands,
            "generated_by": config.generated_by,
            "role": config.role,
            "entry": rel in result.entry_points,
            "startup": rel in startup,
            "order": order.get(rel),
            "errors": errors.get(rel, 0),
            "warnings": warnings.get(rel, 0),
            "settings": sum(1 for defs in result.settings.values()
                            for d in defs if d.file == rel),
            "aliases": sum(1 for defs in result.aliases.values()
                           for d in defs if d.file == rel),
            "binds": sum(1 for defs in result.binds.values()
                         for d in defs if d.file == rel),
        })
    files.sort(key=lambda f: (f["dir"], f["name"].lower()))

    return {
        "root": str(result.root),
        "cfg_root": str(result.cfg_root),
        "files": files,
        "entry_points": result.entry_points,
        "totals": {
            "files": len(files),
            "lines": sum(f["lines"] for f in files),
            "bytes": sum(f["bytes"] for f in files),
            "errors": sum(errors.values()),
            "warnings": sum(warnings.values()),
        },
    }


def _cfg_file(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """One file's text, for viewing. Never writes, and never leaves the scan.

    The path has to name a file the scan already found; anything else is
    refused rather than read, so this cannot be talked into opening something
    outside the folder that was chosen.
    """
    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    wanted = str(body.get("path") or "")
    config = next((c for c in result.files.values() if c.relative == wanted), None)
    if config is None:
        return {"ok": False, "error": f"{wanted} is not part of the scan"}

    from . import fileio

    raw = config.path.read_bytes()
    text = raw.decode(config.document.encoding, errors="replace")
    marks: Dict[str, list] = {}
    for issue in result.issues:
        if issue.file == wanted:
            marks.setdefault(str(issue.line), []).append({
                "severity": issue.severity.name.lower(),
                "message": issue.message,
                "code": issue.code,
            })

    return {
        "path": wanted,
        "name": config.name,
        "text": text,
        "revision": fileio.digest(raw),
        "encoding": config.document.encoding,
        "newline": "CRLF" if config.document.newline == "\r\n" else "LF",
        "commands": config.is_commands,
        "generated_by": config.generated_by,
        "issues": marks,
    }


def _cfg_plugins(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The self-contained features the collection defines. Read-only."""
    from . import plugins

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    found = plugins.find(result)
    payload = plugins.as_dict(found)
    _mark_made(result, payload["plugins"])
    payload["suspect"] = sum(1 for c in payload["plugins"] if c.get("suspect"))
    payload["trash"] = _script_trash(state, {})["items"]
    payload["empty_sections"] = [
        {"file": f, "name": n, "line": ln}
        for f, n, ln in getattr(plugins.find, "empty_sections", [])
    ]
    return payload


def _live_binds(result) -> Dict[str, Any]:
    """Every key as the game has it now: ``{physical key: bind}``.

    With a profile picked on the Keyboard tab that is the profile's keyboard,
    not the default layout's -- a script saved while a profile is on goes into
    the profile, so reading the default layout would show the old key.
    """
    from . import cfgscan, layouts

    active = _current_profile(result)
    if active is not None:
        final, _ = cfgscan.profile_layout(
            result, active, layouts.load_pins(result.root).get(active, []))
        return dict(final)
    chain = cfgscan.startup_chain(result)
    out: Dict[str, Any] = {}
    for key in result.binds:
        winner = cfgscan._effective_bind(result, chain, key)
        if winner is not None and winner.file in chain:
            out[cfgscan.physical_key(winner.key)] = winner
    return out


def _made_keys(live: Dict[str, Any], alias: str, result=None) -> List[Any]:
    """The binds that run a Script Builder script, in a steady order."""
    from . import scriptgen

    def runs(body: str, depth: int = 0) -> bool:
        # A shared shift key runs the top script, which runs the one below.
        if not alias or depth > 12 or not body:
            return False
        if scriptgen._runs_own(body, alias):
            return True
        head = body.strip().strip(chr(34)).lstrip("+-").split(";")[0].strip().lower()
        below = scriptgen._own_block(result, head) if result is not None and head else None
        return below is not None and runs(str(below["spec"].get("key_before") or ""), depth + 1)

    return sorted((b for b in live.values() if runs(b.body or "")), key=lambda b: b.key.lower())


def _mark_made(result, cards: list) -> None:
    """Say which Scripts-tab cards Script Builder made, so they get a tab of
    their own and an Edit button that opens them in the builder again."""
    from . import keys, scriptgen

    live = _live_binds(result)
    for config in result.files.values():
        try:
            text = config.path.read_bytes().decode(config.document.encoding, errors="replace")
        except OSError:
            continue
        if scriptgen.MARK not in text:
            continue
        for block in scriptgen.own_blocks(text):
            spec = block["spec"]
            on = _made_keys(live, str(spec.get("alias") or ""), result)
            for card in cards:
                if (card["file"] == config.relative and card["line"] <= block["last"]
                        and card["end_line"] >= block["first"]):
                    # Built and checked by the builder: a shift script that
                    # rewires another key does so on purpose.
                    if card.get("suspect"):
                        card["suspect"] = False
                        card["notes"] = [n for n in card.get("notes", [])
                                         if n.get("code") != "state-redefines-other"]
                    # The keys as the game has them now, so saving the script
                    # on other keys shows here straight away.
                    card["bound_to"] = [b.key for b in on]
                    card["bound_labels"] = [keys.label(b.key) for b in on]
                    target = str(spec.get("target") or "")
                    if on and target and spec.get("mode") == "shift":
                        shift = " / ".join(card["bound_labels"])
                        card["made_keys"] = (
                            f"Hold {shift}, press {keys.label(target)}"
                            if spec.get("style") == "hold"
                            else f"{shift}, then {keys.label(target)}")
                    card["made"] = {"alias": block["spec"].get("alias", ""),
                                    "name": block["spec"].get("name", ""),
                                    "mode": block["spec"].get("mode", "")}


def _unclaimed_keys(result, found) -> list:
    """The script's keys that nothing else in the collection also binds.

    A key some other line already binds is left alone. Adding ours after it
    would settle which of the two wins by whichever happens to be read last,
    and quietly overriding a bind the user wrote is worse than leaving the key
    as they had it.
    """
    free = []
    for binding in found.bound_to:
        others = [b for b in result.binds.get(binding, [])
                  if (b.body or "").strip().strip(chr(34)).lower()
                  != (found.entry or "").lower()]
        if not others:
            free.append(binding)
    return free


def _cfg_plugin_toggle(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Switch one feature block off or back on, by commenting it out.

    The block is located by re-reading the collection rather than trusting the
    line numbers the page happens to be holding: the file may have been edited
    since it loaded, and commenting out the wrong span would be silent damage.
    """
    from . import cfgscan, defaults, plugins

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    wanted = str(body.get("id") or "")
    enable = bool(body.get("enable"))

    found = next((p for p in plugins.find(result)
                  if f"{p.file}:{p.line}" == wanted), None)
    if found is None:
        return {"ok": False, "error": "that script is no longer where it was; re-read the list"}
    if found.enabled == enable:
        return {"path": found.file, "name": found.name,
                "enabled": found.enabled, "changed": False}

    config = next((c for c in result.files.values() if c.relative == found.file), None)
    if config is None:
        return {"ok": False, "error": f"{found.file} is not part of the scan"}

    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    # Normalised to plain newlines for the edit, then given the file's own
    # ending back below -- the same round trip the editor uses.
    flat = cfglang.restore_newlines(original, chr(10), False)
    updated = plugins.set_enabled(flat, found.line, found.end_line, enable)

    # A Script Builder script knows its own key and what that key did before,
    # so it puts exactly that back instead of the game's default.
    made = _scriptgen_block(flat, found)
    if made is not None:
        updated = cfglang.restore_newlines(
            updated, config.document.newline, config.document.trailing_newline)
        session = backup.BackupSession(
            note=f"{'enabled' if enable else 'disabled'} {found.name}")
        session.add(config.path)
        cfglang.write_config_text(config.path, updated, config.document.encoding)
        backup.prune()
        state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
        if enable and _scriptgen_on_other(state, made):
            # The key has another shift script on it now: this one goes on
            # top of it, so the key runs both.
            _scriptgen_save(state, {"spec": made, "binding": made.get("binding"), "force": True})
            key = None
        else:
            if not enable:
                _scriptgen_rechain(state, made)
            key = _scriptgen_rekey(state, made, enable)
        return {
            "path": found.file, "name": found.name, "enabled": enable,
            "restored": [key] if key and not enable else [], "dropped": 0,
            "changed": True, "backup": session.stamp,
            "lines": found.end_line - found.line + 1, "builder": True,
        }

    # The keys this script was holding, and what CS2 does with them itself.
    restored, dropped = [], []
    if enable:
        updated, dropped = plugins.drop_stock(updated, found.bound_to)
    else:
        free = _unclaimed_keys(result, found)
        if free:
            table = defaults.load(state.cs2_install)
            updated, restored = plugins.restore_stock(
                updated, found.end_line, free, table)

    updated = cfglang.restore_newlines(
        updated, config.document.newline, config.document.trailing_newline)

    session = backup.BackupSession(
        note=f"{'enabled' if enable else 'disabled'} {found.name}")
    session.add(config.path)
    cfglang.write_config_text(config.path, updated, config.document.encoding)
    backup.prune()

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return {
        "path": found.file, "name": found.name, "enabled": enable,
        "restored": restored, "dropped": len(dropped),
        "changed": True, "backup": session.stamp,
        "lines": found.end_line - found.line + 1,
    }


def _cfg_plugin_set_state(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Jump a toggle/cycle script straight to one of its states.

    "GM" cycling warmup -> 5v5 -> ... is the motivating case: instead of
    pressing its key through however many steps separate wherever it is now
    from the one that is actually wanted, this points the dispatcher there
    directly, so the *next* press lands on it in one.

    Only takes effect the next time the key (or this collection's own
    apply-saved-settings reload, if it has one) actually runs the dispatcher
    -- editing the file changes what happens next, not what is already
    running in a live game.
    """
    from . import cfgscan, keys, plugins

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    wanted = str(body.get("id") or "")
    state_name = str(body.get("state") or "")

    found = next((p for p in plugins.find(result) if f"{p.file}:{p.line}" == wanted), None)
    if found is None:
        return {"ok": False, "error": "that script is no longer where it was; re-read the list"}
    if found.kind not in ("toggle", "cycle"):
        return {"ok": False, "error": f"{found.name} has no states to jump to"}
    if not found.enabled:
        return {"ok": False, "error": f"{found.name} is switched off"}

    valid = {s.lower(): s for s in found.states}
    target = valid.get(state_name.lower())
    if target is None:
        return {"ok": False, "error": f'"{state_name}" is not one of {found.name}’s states'}

    current = result.effective_alias(found.entry.lower()) if found.entry else None
    if current is None:
        return {"ok": False, "error": f"'{found.entry}' is not a defined alias in this collection"}
    if current.body.strip().lower() == target.lower():
        return {"ok": True, "changed": False, "name": found.name, "state": target}

    config = next((c for c in result.files.values() if c.relative == current.file), None)
    if config is None:
        return {"ok": False, "error": f"{current.file} is not part of the scan"}

    try:
        _, new_text = cfgscan.set_dispatcher_state(result, found.entry, target)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}

    session = backup.BackupSession(note=f"{found.name}: jump to {target} (web)")
    session.add(config.path)
    cfglang.write_config_text(config.path, new_text, config.document.encoding)
    backup.prune()

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return {
        "ok": True, "changed": True, "name": found.name, "state": target,
        "backup": None if session.empty else session.stamp,
        "bound_to": found.bound_to,
        "bound_labels": [keys.label(b) for b in found.bound_to],
        "apply_keys": _apply_keys(state.cfg_scan),
    }


def _cfg_keys(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """What every key in the collection is bound to, ready to draw.

    Where a key runs one of the collection's own features, that is worth
    saying: it is the difference between "this key types something" and "this
    key is one of your tools".
    """
    from . import keys, plugins

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    features = {}
    for feature in plugins.find(result):
        if feature.entry:
            features.setdefault(feature.entry.lower(), feature)

    from . import cfgscan

    chain = cfgscan.startup_chain(result)
    active = _current_profile(result)
    profile_keys = None
    if active is not None:
        from . import layouts

        profile_keys, _gone = cfgscan.profile_layout(
            result, active, layouts.load_pins(result.root).get(active, []))
    bound = {}
    for key, entries in result.binds.items():
        # What the game ends up with: the last bind to load at startup, in
        # any spelling of the key (CS2 reads "e" as scancode8). A match
        # profile's binds only apply once its key is pressed, so they do not
        # decide what the board shows.
        if profile_keys is not None:
            # A profile is active: the board is that profile's keyboard.
            winner = profile_keys.get(cfgscan.physical_key(key))
            if winner is None:
                continue
        elif chain:
            winner = cfgscan.startup_bind(result, chain, key)
            if winner is None:
                continue
        else:
            winner = max(entries, key=lambda b: b.order)
        command = (winner.body or "").strip().strip('"')
        if not command:
            # bind "key" "" -- cleared, e.g. by a new empty profile. Free.
            continue
        feature = features.get(command.lower())
        bound[key] = {
            "key": key,
            "label": keys.label(key),
            "command": command,
            "file": winner.file,
            "line": winner.line,
            "comment": (winner.comment or "").strip(),
            "shadowed": len(entries) - 1,
            "script": feature.name if feature else None,
            "script_id": f"{feature.file}:{feature.line}" if feature else None,
            "kind": feature.kind if feature else None,
            "enabled": feature.enabled if feature else True,
        }

    # What the game itself currently has. The configs say what would happen if
    # they were exec'd; this says what is actually bound, and the two disagree
    # more often than people expect -- a bind made in the settings menu never
    # touches a config file, and a config that never ran describes a state that
    # does not exist.
    live_binds, differences, written, live_why = {}, [], None, ""
    try:
        from . import live as livecfg

        state.refresh()
        user = state.user_for(body.get("account"))
        folder = user.video_cfg.parent
        # Both sides keyed the same way. A config writing bind "e" and the
        # game writing scancode8 mean the same key, and comparing them as
        # written reports one key as two.
        from . import defaults as keydefaults

        # Every entry that stands for the same physical key, not just the
        # first: a collection can bind one key under more than one spelling.
        canon: Dict[str, list] = {}
        for key in bound:
            canon.setdefault(keydefaults.normalise(key), []).append(key)
        configured = {keydefaults.normalise(k): b["command"]
                      for k, b in bound.items()}
        found = livecfg.summary(folder, configured)
        live_binds = found["binds"]
        differences = found["differences"]
        written = found["written"]
        app_pairs, app_aliases = None, None
        for key, command in live_binds.items():
            same = canon.get(key) or ([key] if key in bound else [])
            if same:
                for name in same:
                    entry = bound[name]
                    entry["live"] = command
                    entry["agrees"] = livecfg._same_command(
                        command, entry["command"])
                    if not entry["agrees"]:
                        # A script moved the key on purpose (a shift key was
                        # held when CS2 saved): the config's own work, not a
                        # disagreement.
                        if app_pairs is None:
                            app_pairs, app_aliases = _app_bind_sets(result)
                        if _is_app_bind(key, command, app_pairs, app_aliases):
                            entry["agrees"] = True
                            entry["script_moved"] = command
            else:
                if app_pairs is None:
                    app_pairs, app_aliases = _app_bind_sets(result)
                if _is_app_bind(key, command, app_pairs, app_aliases):
                    continue    # left on the key by a script, not a real bind
                # Bound in the game and nowhere in the collection. Shown, or
                # the board would call a key free that is not.
                bound[key] = {
                    "key": key, "label": keys.label(key), "command": command,
                    "file": "", "line": 0, "comment": "", "shadowed": 0,
                    "script": None, "script_id": None, "kind": None,
                    "enabled": True, "live": command, "agrees": True,
                    "game_only": True,
                }
        # A key the collection binds and the game does not. Easy to miss and
        # the most telling of the three: it usually means the file never ran.
        for key, entry in bound.items():
            if (keydefaults.normalise(key) not in live_binds
                    and not entry.get("game_only")):
                entry["live"] = ""
                entry["agrees"] = False
    except Exception as exc:
        # Reading the game's own files is a bonus, not a requirement -- the
        # board still works from the configs alone -- but swallowing the reason
        # is how a silent failure stays silent, so it is reported.
        live_why = f"{type(exc).__name__}: {exc}"

    # Whether each non-script key is still doing exactly what CS2 ships out of
    # the box, or something this collection chose on purpose -- the board
    # colors the two differently. Left unset (not False) when the game cannot
    # be found, so an unknown stays unknown rather than reading as "custom".
    from . import defaults as keydefaults
    from . import live as livecfg

    defaults_table = _defaults_table(state)
    if defaults_table:
        for entry in bound.values():
            if entry["script"]:
                continue
            stock = keydefaults.for_key(defaults_table, entry["key"])
            if stock:
                entry["is_default"] = livecfg._same_command(entry["command"], stock)

    _mark_script_keys(result, bound)

    # The lights on the desk follow this board. Never fatal to the board.
    try:
        state.rgb.update(bound)
    except Exception:
        pass

    return {
        "bound": bound,
        "count": len(bound),
        "scripted": sum(1 for b in bound.values() if b["script"]),
        "baseline_known": bool(defaults_table or live_binds),
        "live": {"available": bool(live_binds), "count": len(live_binds),
                 "written": written, "differences": differences,
                 "why": live_why},
    }


def _is_app_bind(key: str, command: str, pairs: set, aliases: set) -> bool:
    from . import history

    cmd = history._norm_cmd(command)
    head = cmd.split(" ")[0] if cmd else ""
    return (key, cmd) in pairs or bool(head and head in aliases)


def _mark_script_keys(result, bound: Dict[str, Any]) -> None:
    """Keys a Script Builder shift script changes while it is on (1, 2, 3
    while Mouse 5 is held) keep their normal job on the board, with a note
    that a script is loaded on them, so they never read as a clash."""
    from . import cfgscan, keys, scriptgen

    try:
        specs = [s for s in scriptgen.all_specs(result) if s.get("mode") == "shift"]
    except Exception:
        return
    if not specs:
        return
    live = _live_binds(result)
    by_phys: Dict[str, str] = {}
    for name in bound:
        by_phys.setdefault(cfgscan.physical_key(name), name)
    style_word = {"hold": "hold", "toggle": "press", "next": "press"}
    for spec in specs:
        alias = str(spec.get("alias") or "")
        on = _made_keys(live, alias, result)
        if alias and not on:
            continue    # switched off or not on any key
        via = keys.label(on[0].key) if on else keys.label(str(spec.get("binding") or ""))
        word = style_word.get(str(spec.get("style") or "next"), "press")
        roles = [(str(spec.get("target") or ""), "changes")]
        roles += [(str(k), "stops") for k in (spec.get("cancel") or [])]
        for key, role in roles:
            if not key:
                continue
            phys = cfgscan.physical_key(key)
            name = by_phys.get(phys)
            if name is None:
                continue    # nothing on the key normally: nothing to clash with
            text = (f"Script loaded: {word} {via}, then this key runs \u201c{spec.get('name')}\u201d"
                    if role == "changes" else
                    f"Script loaded: switches \u201c{spec.get('name')}\u201d off")
            bound[name].setdefault("script_also", []).append(
                {"name": str(spec.get("name") or ""), "via": via, "role": role,
                 "style": str(spec.get("style") or "next"), "text": text})


def _not_bindable(code: str) -> str:
    """Why a control on the page cannot take a CS2 bind, in plain words."""
    if code.lower() in ("mouse6", "mouse7"):
        return ("CS2 can't bind Mouse " + code[5:] +
                ". Map it to a key in your mouse app, then bind that key.")
    return code + " can't be bound in CS2."


def _cfg_key_options(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """What one key could be set to, and what it is set to now.

    Read-only. The page asks for this when a key is picked, so the list is
    built per key rather than once: the stock bind and the current bind are
    both particular to the key being looked at.
    """
    from . import commands, keys

    result = getattr(state, "cfg_scan", None)
    binding = str(body.get("binding") or "").strip()
    if not binding and body.get("code"):
        binding = keys.from_code(str(body["code"])) or ""
        if not binding:
            return {"ok": False, "error": _not_bindable(str(body["code"]))}
    if not binding:
        return {"ok": False, "error": "no key given"}

    state.refresh()
    return {"ok": True, **commands.options(result, binding, state.cs2_install)}


def _fix_survey(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Everything the repairs tab draws. Reads only."""
    from . import quickfix

    return quickfix.survey()


def _fix_run(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Run one repair.

    The guards live in :mod:`cs2cfg.quickfix` rather than here, because they
    are properties of the repair -- whether it would disconnect a match,
    whether it would take away the only keyboard -- and must hold whoever calls
    it, not only this endpoint.
    """
    from . import quickfix

    fix_id = str(body.get("id") or "")
    if not fix_id:
        raise ValueError("which repair?")
    return quickfix.run(fix_id, body)


def _audio_pin_from_prefs() -> "Any":
    """The saved choice, as the keeper wants it."""
    from . import audio
    from .cli import load_prefs

    ui = (load_prefs().get("ui") or {})
    return audio.Pin(output=str(ui.get("audio_output") or ""),
                     input=str(ui.get("audio_input") or ""),
                     enforce=ui.get("audio_enforce", True) is not False)


def _audio(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Which endpoints exist, which are pinned, and whether it is holding."""
    from . import audio

    keeper = audio.shared()
    if not keeper.pin.anything:
        # First read of the session: adopt whatever was saved, so the pin is
        # enforced from the moment the app is open rather than from the first
        # time somebody happens to look at this page.
        keeper.set_pin(_audio_pin_from_prefs())
    return audio.summary()


def _goxlr_context(state: State, ui: Optional[Dict[str, Any]] = None,
                   account: Optional[str] = None) -> Dict[str, Any]:
    from . import goxlr, setups
    from .cli import load_prefs
    if ui is None:
        account = _active_account(state)
        ui = profiles.ui_for(load_prefs(), account)
    names = [s["name"] for s in setups.listing(ui)["setups"]]
    return {"setup_names": names, "bindings": goxlr.bindings(ui, account, names)}


def _goxlr(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import goxlr
    return {"ok": True, **goxlr.detect(str(body.get("serial") or "")), **_goxlr_context(state)}


def _goxlr_switch(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import goxlr
    kind = str(body.get("kind") or "")
    if kind not in ("device", "mic"):
        return {"ok": False, "error": "Choose a device or mic profile."}
    try:
        result = state.goxlr.switch(str(body.get("backend") or ""),
                                    str(body.get("serial") or ""),
                                    {kind: str(body.get("profile") or "")})
        return {"ok": True, **result, **_goxlr_context(state)}
    except goxlr.GoXLRError as exc:
        return {"ok": False, "error": str(exc), "needs_refresh": True}


def _goxlr_bind(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import goxlr
    from .cli import load_prefs, save_prefs
    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)
    name = str(body.get("setup") or "")
    context = _goxlr_context(state, ui, account)
    if name not in context["setup_names"]:
        return {"ok": False, "error": "Save that Setup in Settings > Apply first."}
    value = None
    if not body.get("remove"):
        current = goxlr.detect(str(body.get("serial") or ""))
        if current["backend"] != "utility" or not current["can_switch"]:
            return {"ok": False, "error": "Connect a GoXLR through Utility before linking."}
        choices = {k: v for k, v in current["current"].items() if v}
        if not choices:
            return {"ok": False, "error": "Refresh GoXLR profiles before linking."}
        value = {"backend": "utility", "serial": current["serial"], "profiles": choices}
    profiles.remember(prefs, account, goxlr.update_binding(ui, account, name, value))
    save_prefs(prefs)
    return {"ok": True, **_goxlr_context(state)}


def _goxlr_setup_use(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import goxlr
    from .cli import load_prefs
    name = str(body.get("setup") or "")
    account = _active_account(state)
    ui = profiles.ui_for(load_prefs(), account)
    context = _goxlr_context(state, ui, account)
    if name != ui.get("setup_live"):
        return {"ok": False, "error": "That Setup is no longer selected."}
    binding = context["bindings"].get(name)
    if not binding:
        return {"ok": True, "skipped": True}
    try:
        result = state.goxlr.switch(binding.get("backend"), binding.get("serial"),
                                    binding.get("profiles") or {})
        return {"ok": True, **result, **context}
    except goxlr.GoXLRError as exc:
        return {"ok": False, "error": str(exc), "needs_refresh": True}


def _audio_pin(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Save the choice, apply it now, and keep it there.

    Saved before it is applied. A device that is unplugged cannot be made the
    default today, but the choice is still what the player wants tomorrow --
    dropping it because the headset is off would be the opposite of the point.
    """
    from . import audio
    from .cli import load_prefs, save_prefs

    pin = audio.Pin(
        output=str(body.get("output") or ""),
        input=str(body.get("input") or ""),
        enforce=bool(body.get("enforce", True)),
    )

    prefs = load_prefs()
    ui = prefs.setdefault("ui", {})
    ui["audio_output"] = pin.output
    ui["audio_input"] = pin.input
    ui["audio_enforce"] = pin.enforce
    save_prefs(prefs)

    keeper = audio.shared()
    keeper.set_pin(pin)

    steps = []
    for kind in (audio.OUTPUT, audio.INPUT):
        wanted = pin.wanted(kind)
        if not wanted:
            continue
        result = audio.apply(wanted, kind)
        steps.append({"kind": kind, **result})

    out = audio.summary()
    out["steps"] = steps
    return out


def _net_start(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Begin a measurement and return immediately.

    Deliberately not run on a timer or at startup: it is real traffic on the
    very link being measured, and a check that runs itself constantly is one
    nobody reads.
    """
    from . import netcheck

    try:
        samples = int(body.get("samples") or netcheck.SAMPLES)
    except (TypeError, ValueError):
        samples = netcheck.SAMPLES
    return netcheck.start(samples)


def _net(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """How far the measurement has got, with every reply so far.

    Polled while it runs so the page can draw the line as it is measured
    rather than showing a spinner for the length of it.
    """
    from . import netcheck

    return netcheck.progress()


def _servers_ping(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    from . import serverping
    if state.server_ping is None:
        return {"running": False, "updated_at": None, "regions": [],
                "completed": 0, "total": 0, "max_ping": None,
                "preferred_code": "dxb", "source": "fallback", "error": ""}
    result = state.server_ping.snapshot()
    result.update(max_ping=None, preferred_code="dxb")
    try:
        user = state.user_for(_active_account(state))
        result["max_ping"] = serverping.read_max_ping(
            user.video_cfg.parent / "cs2_user_convars_0_slot0.vcfg")
    except steam.SteamError:
        pass
    return result


def _servers_ping_start(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import serverping
    from .paths import user_data_dir
    if state.server_ping is None:
        state.server_ping = serverping.ServerPing(user_data_dir() / "sdr-relays.json")
    state.server_ping.start()
    return _servers_ping(state, body)


def _server_lock_service(state: State):
    from . import serverlock, serverping
    from .paths import user_data_dir
    if getattr(state, "server_lock", None) is None:
        root = user_data_dir()
        cached = serverping.ServerPing(root / "sdr-relays.json")

        def context():
            return serverlock.discover_context(state)

        def directory():
            survey = state.server_ping or cached
            return survey.directory_snapshot()

        def survey():
            return state.server_ping.snapshot() if state.server_ping else {}

        state.server_lock = serverlock.shared(context, directory, survey)
    return state.server_lock


def _servers_lock(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    return _server_lock_service(state).snapshot()


def _servers_lock_prepare(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    return _server_lock_service(state).prepare(str(body.get("code", "")))


def _servers_lock_change(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    if body.get("confirmed") is not True:
        raise ValueError("Review the region lock warning first.")
    return _server_lock_service(state).begin(body.get("action"), body.get("plan_id"))


def _servers_lock_cancel(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    return _server_lock_service(state).cancel()


def _servers_log_enable(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Use the existing safe, backed-up launch-options writer; Steam must be closed."""
    user = state.user_for(_active_account(state))
    options = steam.read_launch_options(user)
    if not re.search(r"(?:^|\s)-condebug(?=\s|$)", options, re.I):
        session = backup.BackupSession(note="enable read-only CS2 server detection (-condebug)")
        steam.write_launch_options(user, (options.rstrip() + " -condebug").strip(), session)
    return {"detail": "Console logging enabled for this account. Start Steam and CS2, then join a match."}


def _temps_elevate(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Raise the one prompt, and start the privileged reader behind it.

    Only the reader is elevated. See the note in :mod:`cs2cfg.temps`: this app
    starts CS2 through the steam:// protocol, and doing that from an elevated
    process starts Steam elevated too.
    """
    from . import temps

    return temps.start_helper()


def _focus(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Pull the app back in front, for changes waiting to be confirmed.

    Refused outright while CS2 holds the foreground. Taking focus from a game
    in progress does not just annoy -- it drops the player out of a live round,
    which is a far worse outcome than a setting staying unconfirmed for a few
    minutes. The page keeps its prompt either way; the only thing withheld is
    the grab.
    """
    from . import desktop, window

    try:
        game = window.find_game_window("cs2.exe")
        if game is not None and window.foreground_hwnd() == game.hwnd:
            return {"ok": True, "raised": False, "reason": "cs2_foreground"}
    except Exception:
        pass                            # never let the check block the raise

    try:
        raised = desktop.focus_existing_window(same_process=True)
    except Exception as exc:
        return {"ok": False, "raised": False, "error": str(exc)}
    # False means Windows would not hand focus over and the taskbar entry was
    # flashed instead; the prompt is still up, so this is not an error.
    return {"ok": True, "raised": bool(raised),
            "reason": "" if raised else "flashed_instead"}


def _cfg_starter(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Report, or build, the config a fresh account does not have yet.

    Without ``create`` this only looks: the page can show what is missing and
    what would be written before anything is. Nothing existing is ever
    overwritten either way -- see :mod:`cs2cfg.starter`.
    """
    from . import cfgscan, starter

    state.refresh()
    if not state.cs2_install:
        return {"ok": False, "error":
                "CS2 could not be found, so there is nowhere to put a config."}

    cfg_root = steam.cfg_dir(state.cs2_install)
    folder = str(body.get("folder") or state.cfg_folder).strip().strip("/\\")
    if not folder:
        return {"ok": False, "error": "no folder name given"}
    from .configbundle import safe_relative
    folder = safe_relative(folder)

    outcome = starter.plan(cfg_root, folder)
    shape = {
        "ok": True,
        "folder": str(outcome.root),
        "name": folder,
        "complete": outcome.complete,
        "launch_target": outcome.launch_target,
        "missing": [{"file": p.relative, "purpose": p.purpose}
                    for p in outcome.missing],
        "present": [p.relative for p in outcome.pieces if p.exists],
        "autoexec": outcome.autoexec_exists,
    }
    if not body.get("create"):
        return shape

    from . import firstrun
    from .cli import load_prefs
    if profiles.ui_for(load_prefs(), _active_account(state)).get(firstrun.CFG_WRITE_KEY) is not True:
        return {"ok": False, "error": "Allow config files in Setup first."}
    if steam.cs2_running():
        return {"ok": False, "error": "Close CS2 before creating config files."}

    session = backup.BackupSession(note=f"starter config in {folder}")
    try:
        result = starter.create(cfg_root, folder, session)
    except OSError as exc:
        return {"ok": False, "error": f"could not write into {outcome.root}: {exc}"}

    backup.prune()
    # The new files only matter once something scans them.
    try:
        state.cfg_scan = cfgscan.scan(outcome.root)
    except OSError:
        pass
    result.update(shape)
    result["complete"] = True
    result["backup"] = None if session.empty else session.stamp
    return result


def _first_binds_file(result) -> Optional[str]:
    """Where a bind goes in a collection that has none yet.

    Preference in order: the file the starter creates for binds, then anything
    else named like a binds file, then the last plain command file the startup
    chain reaches -- last because a bind should win over what ran before it.

    Generated files are never chosen. They are rewritten wholesale by `apply`,
    so a bind written into one would disappear without explanation.
    """
    from . import starter

    usable = [c for c in result.files.values()
              if c.is_commands and not c.generated_by]
    if not usable:
        return None

    by_relative = {c.relative: c for c in usable}
    for candidate in by_relative:
        if candidate.lower().endswith(starter.BINDS_FILE):
            return candidate
    named = [r for r in by_relative if "bind" in r.rsplit("/", 1)[-1].lower()]
    if named:
        return sorted(named)[0]

    ordered = [name for name, _depth in result.exec_chain if name in by_relative]
    if ordered:
        return ordered[-1]
    return sorted(by_relative)[-1]


def _profile_bind(state: State, result, profile_file: str, binding: str,
                  command: str, clearing: bool) -> Dict[str, Any]:
    """Change one key in the active profile's own file, then put the
    profile back on the keyboard so the game gets it too."""
    from . import cfgscan, commands, keys

    config = next(c for c in result.files.values() if c.relative == profile_file)
    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    lines = cfglang.restore_newlines(original, chr(10), False).split(chr(10))
    mine = [b for b in cfgscan.binds_for_key(result, binding) if b.file == profile_file]
    body_text = "" if clearing else command
    changed = None
    for b in sorted(mine, key=lambda b: -b.order):
        index = b.line - 1
        if not (0 <= index < len(lines) and "bind" in lines[index]):
            continue
        was = (b.body or "").strip().strip(chr(34))
        lines[index] = lines[index].replace(chr(34) + was + chr(34),
                                            chr(34) + body_text + chr(34), 1)
        changed = "unbound" if clearing else f"was {was}"
        break
    if changed is None:
        if clearing:
            return {"ok": False, "error": f"{keys.label(binding)} is not bound to anything"}
        while lines and not lines[-1].strip():
            lines.pop()
        lines.append(f'bind "{binding}" "{command}"')
        changed = "added"

    note = ("unbound " if clearing else "bind ") + keys.label(binding)
    session = backup.BackupSession(note=f"{note} in profile {profile_file}")
    session.add(config.path)
    cfglang.write_config_text(
        config.path,
        cfglang.restore_newlines(chr(10).join(lines), config.document.newline,
                                 config.document.trailing_newline),
        config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    _sync_active_layout(state, state.cfg_scan)
    return {
        "ok": True, "binding": binding, "label": keys.label(binding),
        "command": "" if clearing else command,
        "unbound": clearing, "changed": changed, "file": profile_file,
        "profile": profile_file,
        "backup": session.stamp,
        "apply_keys": _apply_keys(state.cfg_scan),
        "unknown": bool(command) and not commands.is_offered(command),
    }


def _cfg_bind(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Put a command on a key, or take the key's binding away.

    An existing bind for the key is rewritten in place so whatever comment sits
    beside it survives; otherwise the line is added next to the other binds
    rather than at the end of a file. A key that already runs something else is
    refused unless the caller insists, because quietly taking a key is how a
    config ends up with a feature nobody can find.
    """
    from . import cfgscan, commands, keys

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    binding = str(body.get("binding") or "").strip()
    if not binding and body.get("code"):
        binding = keys.from_code(str(body["code"])) or ""
        if not binding:
            return {"ok": False, "error": _not_bindable(str(body["code"]))}
    if not binding:
        return {"ok": False, "error": "no key given"}

    command = str(body.get("command") or "").strip().strip(chr(34))
    clearing = bool(body.get("unbind"))
    if not command and not clearing:
        return {"ok": False, "error": "no command given"}

    # A profile is active: the key belongs to that profile alone. Neither the
    # default layout nor any other profile changes.
    profile_file = _current_profile(result)
    if profile_file is not None:
        return _profile_bind(state, result, profile_file, binding, command, clearing)

    # What CS2 really ends up with for this key: only files that load at
    # startup count (a match profile binding the same key does nothing until
    # its own key is pressed), and every spelling of the key counts ("e" and
    # "scancode8" are one key to the game, and the later one wins).
    chain = cfgscan.startup_chain(result)
    existing = [b for b in cfgscan.binds_for_key(result, binding) if b.file in chain]
    winner = existing[-1] if existing else None
    if clearing and winner is None:
        return {"ok": False, "error": f"{keys.label(binding)} is not bound to anything"}

    # Replacing something the user put there deliberately is worth a question.
    if winner is not None and not clearing and not body.get("force"):
        already = (winner.body or "").strip().strip(chr(34))
        # An empty bind ("") is a key a fresh profile cleared: free to take.
        if already and already.lower() != command.lower():
            return {"ok": False, "needs_confirm": True,
                    "taken": [{"file": winner.file, "line": winner.line,
                               "runs": already}],
                    "error": f"{keys.label(binding)} already runs {already}"}

    # Where to write. The bind that wins at startup decides it; otherwise the
    # startup file meant for binds. Never a match profile: CS2 does not load
    # one at launch, so a change written there never reached the game.
    if winner is not None:
        target_file = winner.file
    else:
        target_file = (cfgscan.startup_binds_file(result, chain)
                       or _first_binds_file(result))
        if target_file is None:
            return {"ok": False, "error":
                    "nothing here can hold a bind. Create a starter config on "
                    "the Settings tab, or point the app at the folder your "
                    "config already lives in."}

    # Clearing takes every startup bind of the key away, not just the last:
    # otherwise an earlier one quietly takes over again.
    touched = existing if clearing else ([winner] if winner is not None else [])
    files = sorted({b.file for b in touched} | {target_file})

    texts: Dict[str, str] = {}
    configs = {}
    for name in files:
        config = next((c for c in result.files.values() if c.relative == name), None)
        if config is None:
            return {"ok": False, "error": f"{name} is not part of the scan"}
        configs[name] = config
        original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
        texts[name] = cfglang.restore_newlines(original, chr(10), False)

    changed = None
    for b in sorted(touched, key=lambda b: -b.order):
        lines = texts[b.file].split(chr(10))
        index = b.line - 1
        if not (0 <= index < len(lines) and "bind" in lines[index]):
            continue
        if clearing:
            # Commented rather than deleted: the line says what the key used to
            # do, which is the thing someone will want back.
            lead = len(lines[index]) - len(lines[index].lstrip())
            lines[index] = (lines[index][:lead] + "//" + lines[index][lead:])
            changed = "unbound"
        else:
            was = (b.body or "").strip().strip(chr(34))
            lines[index] = lines[index].replace(chr(34) + was + chr(34),
                                                chr(34) + command + chr(34), 1)
            changed = f"was {was}"
        texts[b.file] = chr(10).join(lines)

    if changed is None:
        if clearing:
            return {"ok": False, "error": "could not find that bind to remove"}
        lines = texts[target_file].split(chr(10))
        anchor = next((i for i, l in enumerate(lines)
                       if l.lstrip().startswith("bind ")), None)
        if anchor is None:
            # Nothing to sit beside: a binds file that still has only its
            # header. Appending is right anyway -- a later bind overrides an
            # earlier one, so the end of the file is where a new one belongs.
            while lines and not lines[-1].strip():
                lines.pop()
            lines.append(f'bind "{binding}" "{command}"')
        else:
            pad = lines[anchor][:len(lines[anchor]) - len(lines[anchor].lstrip())]
            lines.insert(anchor, f'{pad}bind "{binding}" "{command}"')
        texts[target_file] = chr(10).join(lines)
        changed = "added"

    note = ("unbound " if clearing else "bind ") + keys.label(binding)
    session = backup.BackupSession(note=note if clearing else f"{note} to {command}")
    for name in files:
        config = configs[name]
        restored = cfglang.restore_newlines(texts[name], config.document.newline,
                                            config.document.trailing_newline)
        current = config.path.read_bytes().decode(config.document.encoding, errors="replace")
        if restored == current:
            continue
        session.add(config.path)
        cfglang.write_config_text(config.path, restored, config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    return {
        "ok": True, "binding": binding, "label": keys.label(binding),
        "command": "" if clearing else command,
        "unbound": clearing, "changed": changed, "file": target_file,
        "backup": session.stamp,
        "apply_keys": _apply_keys(state.cfg_scan),
        # Said rather than refused: an unknown command is more likely an
        # incomplete catalogue than a mistake, but a typo looks identical.
        "unknown": bool(command) and not commands.is_offered(command),
    }


def _scriptgen_binding(body: Dict[str, Any]) -> str:
    from . import keys

    binding = str(body.get("binding") or "").strip()
    if not binding and body.get("code"):
        binding = keys.from_code(str(body["code"])) or ""
    return binding


def _scriptgen_stock(state, binding: str) -> str:
    """What CS2 itself binds to a key the config leaves alone (Mouse 1 fires)."""
    from . import defaults, scriptgen

    stock = ""
    try:
        if state is not None and getattr(state, "cs2_install", None):
            stock = defaults.for_key(defaults.load(state.cs2_install), binding)
    except Exception:
        stock = ""
    return stock or scriptgen.STOCK_FALLBACK.get(binding, "")


def _scriptgen_key(result, binding: str, entry: str, state=None) -> Dict[str, Any]:
    """Whether the chosen key is free, and what it runs now if it is not."""
    from . import keys

    if not binding:
        return {"binding": "", "label": "", "free": False, "runs": ""}
    entries = (result.binds.get(binding) if result is not None else None) or []
    runs = ""
    if entries:
        runs = (max(entries, key=lambda b: b.order).body or "").strip().strip(chr(34))
    else:
        runs = _scriptgen_stock(state, binding)
    free = not runs or (bool(entry) and runs.lower() == entry.lower())
    from . import scriptgen

    said = scriptgen.describe(runs, result) if runs and not free else ""
    return {"binding": binding, "label": keys.label(binding), "free": free, "runs": said}


def _scriptgen_steps(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: every step the Script Builder offers, grouped."""
    from . import scriptgen

    result = _rescan(state)
    offered = scriptgen.steps(result)
    groups = []
    for step in offered:
        if not groups or groups[-1]["id"] != step["group"]:
            groups.append({"id": step["group"], "name": step["group_name"]})
    return {"ok": True, "steps": offered, "groups": groups,
            "folder": result is not None}


def _scriptgen_now(result, spec: Dict[str, Any], binding: str) -> None:
    """What the two keys do now, on the keyboard in use (a profile counts)."""
    from . import cfgscan

    if result is None:
        return
    live = _live_binds(result)
    for name, key in (("key_now", binding), ("target_now", str(spec.get("target") or ""))):
        if key:
            held = live.get(cfgscan.physical_key(key))
            spec[name] = (held.body or "").strip().strip(chr(34)) if held is not None else ""
    if spec.get("cancel"):
        now = {}
        for key in list(spec.get("cancel") or [])[:32]:
            key = str(key or "")
            held = live.get(cfgscan.physical_key(key)) if key else None
            if held is not None:
                now[key] = (held.body or "").strip().strip(chr(34))
            elif key:
                now[key] = ""
        spec["cancel_now"] = now


_WEAPON_HEAD = re.compile(r"^(slot\d+|lastinv|invprev|invnext|use\s+weapon_\w+)$", re.I)


def _scriptgen_weapon_keys(result, skip=()) -> List[Dict[str, str]]:
    """Every key that picks a weapon (slots, the wheel, Q): the keys that
    should switch a "next press" shift off, so the bomb key goes back to a
    plain drop when another weapon is picked."""
    from . import cfgscan, keys, scriptgen

    if result is None:
        return []
    skipped = {cfgscan.physical_key(k) for k in skip if k}
    out = []
    for phys, held in _live_binds(result).items():
        body = (held.body or "").strip().strip(chr(34))
        # A key already running a builder script counts by its own job.
        found = scriptgen._own_block(result, scriptgen._head(body)) if body else None
        if found is not None:
            body = str(found["spec"].get("key_before") or "")
        parts = [p.strip() for p in body.split(";") if p.strip()]
        if not parts or phys in skipped or not any(_WEAPON_HEAD.match(p) for p in parts):
            continue
        out.append({"binding": held.key, "label": keys.label(held.key)})
    order = lambda k: (0 if k["binding"].startswith("scancode") else 1, int(re.sub(r"\D", "", k["binding"]) or 0), k["binding"])
    return sorted(out, key=order)


def _scriptgen_check(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: what a script would do, its lines, and every check on it."""
    from . import scriptgen

    result = _rescan(state)
    binding = _scriptgen_binding(body)
    spec = dict(body.get("spec") or {})
    spec["binding"] = binding
    if spec.get("target"):
        spec["target_stock"] = _scriptgen_stock(state, str(spec["target"]))
    if binding:
        spec["key_stock"] = _scriptgen_stock(state, binding)
    _scriptgen_now(result, spec, binding)
    key = _scriptgen_key(result, binding, "", state)
    built = scriptgen.build(spec, result, key["label"])
    key = _scriptgen_key(result, binding, built.entry, state)
    if (built.target or {}).get("own"):
        key["free"] = True
    preview = built.as_dict()
    preview["file_text"] = "\n".join(scriptgen.block_lines(built, key["label"])) if built.lines else ""
    weapon = (_scriptgen_weapon_keys(result, (binding, str(spec.get("target") or "")))
              if spec.get("mode") == "shift" else [])
    return {"ok": True, "built": preview, "key": key, "folder": result is not None,
            "weapon_keys": weapon}


def _scriptgen_saved(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: the scripts Script Builder has saved, to open them again.

    The key shown is the one that really runs the script now (read from the
    binds, so a key changed on the Keyboard tab shows here too), and whether
    the script is on is read from the file, the same as the Scripts tab.
    """
    from . import cfgscan, keys, plugins, scriptgen

    result = _rescan(state)
    found = []
    if result is not None:
        live = _live_binds(result)
        blocks = plugins.find(result)
        for config in sorted(result.files.values(), key=lambda c: c.relative):
            try:
                text = config.path.read_bytes().decode(config.document.encoding, errors="replace")
            except OSError:
                continue
            if scriptgen.MARK not in text:
                continue
            for block in scriptgen.own_blocks(text):
                spec = block["spec"]
                alias = str(spec.get("alias") or "")
                plug = next((p for p in blocks if p.file == config.relative
                             and p.line <= block["last"] and p.end_line >= block["first"]), None)
                on = _made_keys(live, alias, result)
                on_keys = [keys.label(b.key) for b in on]
                on_bindings = [b.key for b in on]
                binding = spec.get("binding") or ""
                enabled = plug.enabled if plug is not None else True
                found.append({
                    "spec": spec, "file": config.relative,
                    "id": f"{plug.file}:{plug.line}" if plug is not None else "",
                    "enabled": enabled,
                    "keys": on_keys, "binding_now": on_bindings[0] if on_bindings else "",
                    "key": ", ".join(on_keys) if on_keys else
                           (keys.label(binding) if binding and not enabled else ""),
                    "before": scriptgen.describe(spec["key_before"], result)
                              if spec.get("key_before") else "",
                    "target": keys.label(spec["target"]) if spec.get("target") else ""})
    return {"ok": True, "scripts": found}


def _script_delete(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Move one script to the Trash.

    Its lines leave the config file now, its keys get back what they did
    before it (or CS2's own default), and the apply key empties it in a
    running game. Everything needed to put it back is kept for seven days.
    """
    from . import cfgscan, defaults, keys, plugins, scriptgen, scripttrash

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "Pick your config folder first (Settings)."}
    wanted = str(body.get("id") or "")
    found = next((p for p in plugins.find(result) if f"{p.file}:{p.line}" == wanted), None)
    if found is None:
        return {"ok": False, "error": "That script is no longer where it was. Re-read the list."}
    config = next((c for c in result.files.values() if c.relative == found.file), None)
    if config is None or config.generated_by:
        return {"ok": False, "error": "The app can't change the file this script is in."}

    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    flat = cfglang.restore_newlines(original, chr(10), False)
    made = _scriptgen_block(flat, found)
    lines = flat.split(chr(10))
    first = max(1, found.line - 3)          # the banner above the block
    last = min(found.end_line, len(lines))
    while last > first and not lines[last - 1].strip():
        last -= 1                            # blank lines belong to the next block
    text = chr(10).join(lines[first - 1:last])
    rest = lines[:first - 1] + lines[last:]
    if first - 2 >= 0 and first - 1 < len(rest) and not rest[first - 2].strip() \
            and not rest[first - 1].strip():
        del rest[first - 1]                  # don't leave two blank lines behind

    names = {a.lower() for a in found.aliases}
    held = []
    for bind in _live_binds(result).values():
        words = [w.lower() for w in re.split(r"[;\s]+", (bind.body or "").strip().strip(chr(34))) if w]
        if words and any(w in names for w in words):
            held.append({"binding": bind.key, "body": (bind.body or "").strip().strip(chr(34))})

    updated = cfglang.restore_newlines(chr(10).join(rest), config.document.newline,
                                       config.document.trailing_newline)
    session = backup.BackupSession(note=f"deleted {found.name}")
    session.add(config.path)
    cfglang.write_config_text(config.path, updated, config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    table = None
    given = []
    for entry in held:
        back = ""
        if made is not None and cfgscan.physical_key(entry["binding"]) == \
                cfgscan.physical_key(str(made.get("binding") or "")):
            back = str(made.get("key_before") or "")
        if not back:
            if table is None:
                try:
                    table = defaults.load(state.cs2_install) if state.cs2_install else {}
                except Exception:
                    table = {}
            back = (defaults.for_key(table, entry["binding"]) if table else "") \
                or scriptgen.STOCK_FALLBACK.get(entry["binding"], "")
        if back:
            _cfg_bind(state, {"binding": entry["binding"], "command": back, "force": True})
        else:
            _cfg_bind(state, {"binding": entry["binding"], "unbind": True})
        entry["after"] = back
        given.append({"key": keys.label(entry["binding"]), "does": scriptgen.describe(back, state.cfg_scan)
                      if back else "nothing"})

    if made is not None:
        _scriptgen_rechain(state, made)
    item = scripttrash.add({
        "name": found.name, "file": found.file, "text": text,
        "aliases": [found.spelled.get(a, a) for a in found.aliases],
        "keys": held, "made": bool(made), "alias": (made or {}).get("alias", ""),
    })
    return {"ok": True, "name": found.name, "keys": given, "trash": item["id"],
            "days": scripttrash.KEEP_DAYS, "backup": session.stamp}


def _script_restore(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Take a script out of the Trash and put it back, keys and all."""
    from . import cfgscan, keys, scripttrash

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "Pick your config folder first (Settings)."}
    item = scripttrash.take(str(body.get("id") or ""))
    if item is None:
        return {"ok": False, "error": "That script is no longer in the Trash."}
    clash = [a for a in item.get("aliases", []) if result.effective_alias(a.lower()) is not None]
    if clash:
        scripttrash.put_back(item)
        return {"ok": False, "error": f"You already have a script that uses the name "
                f"“{item['name']}”. Rename or delete that one first."}
    config = next((c for c in result.files.values() if c.relative == item.get("file")
                   and not c.generated_by), None)
    if config is None:
        target = cfgscan.default_target(result)
        config = next((c for c in result.files.values() if c.relative == target), None)
    if config is None:
        scripttrash.put_back(item)
        return {"ok": False, "error": "No config file here can hold it. Create a starter "
                "config on the Settings tab first."}

    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    flat = cfglang.restore_newlines(original, chr(10), False).rstrip(chr(10))
    flat = flat + chr(10) + chr(10) + item["text"] + chr(10)
    updated = cfglang.restore_newlines(flat, config.document.newline,
                                       config.document.trailing_newline)
    session = backup.BackupSession(note=f"restored {item['name']}")
    session.add(config.path)
    cfglang.write_config_text(config.path, updated, config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    # Each key goes back on the script, unless it was given something else
    # since: that is left alone and said.
    put, left = [], []
    live = _live_binds(state.cfg_scan)
    for entry in item.get("keys", []):
        now = live.get(cfgscan.physical_key(entry["binding"]))
        now_body = (now.body or "").strip().strip(chr(34)) if now is not None else ""
        if now_body and now_body != entry.get("after", ""):
            left.append(keys.label(entry["binding"]))
            continue
        _cfg_bind(state, {"binding": entry["binding"], "command": entry["body"], "force": True})
        put.append(keys.label(entry["binding"]))
    if item.get("made") and not put:
        from . import scriptgen

        for block in scriptgen.own_blocks(item["text"]):
            spec = dict(block["spec"])
            if spec.get("binding") and _scriptgen_on_other(state, spec):
                _scriptgen_save(state, {"spec": spec, "binding": spec["binding"], "force": True})
                put.append(keys.label(spec["binding"]))
                left = [k for k in left if k != keys.label(spec["binding"])]
    return {"ok": True, "name": item["name"], "keys": put, "left": left,
            "backup": session.stamp}


def _script_trash(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Read-only: what is in the Trash, and when each one goes for good."""
    from . import keys, scripttrash

    return {"ok": True, "days": scripttrash.KEEP_DAYS, "items": [
        {"id": i["id"], "name": i.get("name", ""), "deleted": i.get("deleted", 0),
         "gone_on": i.get("gone_on", 0), "made": bool(i.get("made")),
         "keys": [keys.label(k["binding"]) for k in i.get("keys", [])]}
        for i in scripttrash.items()]}


def _scriptgen_block(text: str, found) -> Optional[Dict[str, Any]]:
    """The Script Builder spec behind a Scripts-tab block, if it is one."""
    from . import scriptgen

    if scriptgen.MARK not in text:
        return None
    for block in scriptgen.own_blocks(text):
        if block["first"] <= found.end_line and block["last"] >= found.line:
            spec = dict(block["spec"])
            alias = str(spec.get("alias") or "")
            names = {a.lower() for a in (found.aliases or [])}
            spec["entry"] = "+" + alias if "+" + alias in names else alias
            return spec
    return None


def _scriptgen_chain_below(result, spec: Dict[str, Any], binding: str) -> Optional[str]:
    """If this script already sits under other shift scripts on its key,
    what it runs below itself (its earlier job); else None."""
    from . import cfgscan, scriptgen

    alias = scriptgen.slug(re.sub(r"\s+", " ", str(spec.get("name") or "")).strip())
    held = _live_binds(result).get(cfgscan.physical_key(binding))
    body = (held.body or "").strip().strip(chr(34)) if held is not None else ""
    seen = set()
    while body:
        head = body.lstrip("+-").split(";")[0].strip().lower()
        if not head or head in seen:
            return None
        seen.add(head)
        found = scriptgen._own_block(result, head)
        if found is None:
            return None
        if head == alias:
            return None if len(seen) == 1 else str(found["spec"].get("key_before") or "")
        body = str(found["spec"].get("key_before") or "")
    return None


def _scriptgen_on_other(state: State, spec: Dict[str, Any]) -> bool:
    """Whether the script's key now runs another Script Builder shift script."""
    from . import cfgscan, scriptgen

    result = getattr(state, "cfg_scan", None)
    binding = str(spec.get("binding") or "")
    if result is None or not binding or spec.get("mode") != "shift":
        return False
    held = _live_binds(result).get(cfgscan.physical_key(binding))
    body = (held.body or "").strip().strip(chr(34)) if held is not None else ""
    head = body.lstrip("+-").split(";")[0].strip().lower()
    return bool(head) and head != spec.get("alias") and scriptgen._own_block(result, head) is not None


def _scriptgen_rechain(state: State, gone: Dict[str, Any]) -> None:
    """Several shift scripts can share one key: each later one runs the one
    before it. When one in the middle goes (off or deleted), the one built on
    it is saved again on top of what it ran, so the key keeps every other
    script and its own job (voice chat)."""
    from . import scriptgen

    result = getattr(state, "cfg_scan", None)
    alias = str(gone.get("alias") or "")
    if result is None or not alias:
        return
    for config in list(result.files.values()):
        try:
            text = config.path.read_bytes().decode(config.document.encoding, errors="replace")
        except OSError:
            continue
        if scriptgen.MARK not in text:
            continue
        for block in scriptgen.own_blocks(text):
            spec = dict(block["spec"])
            if (spec.get("alias") != alias and spec.get("binding") == gone.get("binding")
                    and scriptgen._runs_own(str(spec.get("key_before") or ""), alias)):
                _scriptgen_save(state, {"spec": spec, "binding": spec["binding"], "force": True,
                                        "key_now": str(gone.get("key_before") or ""),
                                        "no_bind": True})


def _scriptgen_rekey(state: State, spec: Dict[str, Any], enable: bool) -> Optional[Dict[str, Any]]:
    """Put a builder script's key on the script, or give it back what it did.

    Switching off: the key goes back to what it did before the script took it
    (Mouse 5 back to voice chat), else to the game's own default, else is
    cleared. A key that has since been given to something else is left alone.
    """
    from . import cfgscan, keys, scriptgen

    binding = str(spec.get("binding") or "")
    alias = str(spec.get("alias") or "")
    result = getattr(state, "cfg_scan", None)
    if not binding or not alias or result is None:
        return None
    held = _live_binds(result).get(cfgscan.physical_key(binding))
    now = (held.body or "").strip().strip(chr(34)) if held is not None else ""
    if enable:
        if now and not scriptgen._runs_own(now, alias) and now != spec.get("key_before"):
            return None     # the key was given to something else meanwhile
        _cfg_bind(state, {"binding": binding, "command": spec["entry"], "force": True})
        return {"key": binding, "command": spec["entry"], "label": keys.label(binding)}
    if not now or not scriptgen._runs_own(now, alias):
        return None
    back = (str(spec.get("key_before") or "")
            or _scriptgen_stock(state, binding) or scriptgen.STOCK_FALLBACK.get(binding, ""))
    if back:
        _cfg_bind(state, {"binding": binding, "command": back, "force": True})
    else:
        _cfg_bind(state, {"binding": binding, "unbind": True})
    return {"key": binding, "command": back, "label": keys.label(binding)}


def _cfg_bind_user(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """A key changed on the Keyboard/Mouse tab. Shift scripts that give that
    key back (its normal job after Mouse 5 is let go) are saved again, so
    they give back the new job and never put the old one back over it."""
    from . import cfgscan, keys, scriptgen

    answer = _cfg_bind(state, body)
    if not answer.get("ok"):
        return answer
    binding = str(body.get("binding") or "").strip()
    if not binding and body.get("code"):
        binding = keys.from_code(str(body["code"])) or ""
    result = getattr(state, "cfg_scan", None)
    if not binding or result is None:
        return answer
    phys = cfgscan.physical_key(binding)
    redone = []
    for spec in scriptgen.all_specs(result):
        if spec.get("mode") != "shift" or spec.get("lines"):
            continue    # hand-edited lines are the player's own
        touched = [str(spec.get("target") or "")] + [str(k) for k in spec.get("cancel") or []]
        if not any(k and cfgscan.physical_key(k) == phys for k in touched):
            continue
        try:
            done = _scriptgen_save(state, {"spec": dict(spec), "binding": spec.get("binding") or "",
                                           "force": True, "no_bind": True})
        except Exception:
            continue
        if done.get("ok"):
            redone.append(str(spec.get("name") or ""))
    if redone:
        answer = dict(answer, scripts_updated=redone)
    return answer


def _scriptgen_save(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write a Script Builder script into the config and put it on its key.

    Built and checked again here rather than trusting the page: a script the
    checks refuse is never written, whatever asked for it.
    """
    from . import cfgscan, scriptgen

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "Pick your config folder first (Settings)."}
    binding = _scriptgen_binding(body)
    spec = dict(body.get("spec") or {})
    spec["binding"] = binding
    if spec.get("target"):
        spec["target_stock"] = _scriptgen_stock(state, str(spec["target"]))
    if binding:
        spec["key_stock"] = _scriptgen_stock(state, binding)
    _scriptgen_now(result, spec, binding)
    if "key_now" in body:          # re-chaining: what the key did under this script
        spec["key_now"] = str(body["key_now"])
    elif binding and spec.get("mode") == "shift":
        # Saving again a script that other shift scripts on the same key are
        # built on: it keeps its place, or the scripts would run each other
        # in a loop and the key would lose its own job.
        below = _scriptgen_chain_below(result, spec, binding)
        if below is not None:
            spec["key_now"] = below
            body = dict(body, no_bind=True)
    key = _scriptgen_key(result, binding, "", state)
    built = scriptgen.build(spec, result, key["label"])
    if not built.ok:
        problems = [c.text for c in built.checks if c.level == "block"]
        return {"ok": False, "built": built.as_dict(),
                "error": problems[0] if problems else "This script can't be saved yet."}

    key = _scriptgen_key(result, binding, built.entry, state)
    if (built.target or {}).get("own"):
        key["free"] = True      # the shift key keeps its own job, nothing is lost
    if not key["free"] and not body.get("force"):
        return {"ok": False, "needs_confirm": True, "key": key,
                "error": f"{key['label']} already does something else."}

    target = (built.replaces or {}).get("file") or cfgscan.default_target(result)
    if not target and result.entry_points:
        target = result.entry_points[0]
    config = next((c for c in result.files.values() if c.relative == target), None)
    if config is None or config.generated_by:
        return {"ok": False, "error": "No config file here can hold a script. Create a "
                "starter config on the Settings tab first."}

    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    flat = cfglang.restore_newlines(original, chr(10), False)
    text = scriptgen.write_block(flat, chr(10), False, built, key["label"])
    text = cfglang.restore_newlines(text, config.document.newline,
                                    config.document.trailing_newline)
    session = backup.BackupSession(note=f"script builder: {built.spec['name']}")
    session.add(config.path)
    cfglang.write_config_text(config.path, text, config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    # Moved to another key: the old key gets back what it did before.
    moved = (built.replaces or {}).get("binding") or ""
    if moved and moved != binding:
        _scriptgen_rekey(state, {"binding": moved, "alias": built.alias,
                                 "key_before": built.replaces.get("key_before", "")}, False)

    if body.get("no_bind"):
        return {"ok": True, "file": target, "alias": built.entry, "key": key,
                "replaced": bool(built.replaces), "error": "", "backup": session.stamp}
    bound = _cfg_bind(state, {"binding": binding, "command": built.entry, "force": True})
    return {"ok": bool(bound.get("ok")), "file": target, "alias": built.entry,
            "key": key, "replaced": bool(built.replaces),
            "error": bound.get("error", ""), "backup": session.stamp}


def _cfg_plugin_bind(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Move a script onto a different key.

    The existing bind is rewritten where there is one, so the comment beside it
    survives; otherwise a new line is added next to the others. A key that is
    already doing something else is refused unless the caller insists, because
    silently stealing a key is how a config ends up with a dead feature nobody
    can find.
    """
    from . import cfgscan, keys, plugins

    result = _rescan(state)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    wanted = str(body.get("id") or "")
    # The page reports what the browser saw; the config wants a scancode.
    binding = str(body.get("binding") or "").strip()
    if not binding and body.get("code"):
        binding = keys.from_code(str(body["code"])) or ""
        if not binding:
            return {"ok": False,
                    "error": str(body["code"]) + " is not a key this tool can write"}
    if not binding:
        return {"ok": False, "error": "no key given"}

    found = next((p for p in plugins.find(result)
                  if f"{p.file}:{p.line}" == wanted), None)
    if found is None:
        return {"ok": False, "error": "that script is no longer where it was"}
    if not found.entry:
        return {"ok": False, "error": f"{found.name} has nothing to bind"}

    # Who has this key now?
    taken = []
    for existing in result.binds.get(binding, []):
        target = (existing.body or "").strip().strip('"')
        if target.lower() != found.entry.lower():
            taken.append({"file": existing.file, "line": existing.line,
                          "runs": target})
    if taken and not body.get("force"):
        return {"ok": False, "taken": taken, "needs_confirm": True,
                "error": f"{keys.label(binding)} already runs "
                         f"{taken[-1]['runs']}"}

    # Where the script is bound now, if anywhere.
    current = [b for entries in result.binds.values() for b in entries
               if (b.body or "").strip().strip('"').lower() == found.entry.lower()]

    target_file = None
    if current:
        target_file = current[0].file
    else:
        # Put a new bind beside the others rather than at the end of a file.
        counts: Dict[str, int] = {}
        for entries in result.binds.values():
            for b in entries:
                counts[b.file] = counts.get(b.file, 0) + 1
        if counts:
            target_file = max(counts.items(), key=lambda kv: kv[1])[0]
        else:
            # A collection with no binds in it yet -- a new account, or one the
            # starter has just built. There is no busiest file to follow, so
            # fall back to the file meant for binds. Without this the very
            # first bind anyone makes is refused, which is exactly when the
            # Keyboard tab most needs to work.
            target_file = _first_binds_file(result)
            if target_file is None:
                return {"ok": False, "error":
                        "nothing here can hold a bind. Create a starter config on "
                        "the Settings tab, or point the app at the folder your "
                        "config already lives in."}

    config = next((c for c in result.files.values() if c.relative == target_file), None)
    if config is None:
        return {"ok": False, "error": f"{target_file} is not part of the scan"}

    original = config.path.read_bytes().decode(config.document.encoding, errors="replace")
    flat = cfglang.restore_newlines(original, chr(10), False)
    lines = flat.split(chr(10))

    changed = None
    for b in current:
        if b.file != target_file:
            continue
        index = b.line - 1
        if 0 <= index < len(lines) and "bind" in lines[index]:
            lines[index] = lines[index].replace(f'"{b.key}"', f'"{binding}"', 1)
            changed = f"moved from {keys.label(b.key)}"
            break

    if changed is None:
        anchor = next((i for i, l in enumerate(lines)
                       if l.lstrip().startswith("bind ")), None)
        line = f'bind "{binding}" "{found.entry}"'.ljust(60) + f"// {found.name.upper()}"
        if anchor is None:
            # See the note in _cfg_bind: a binds file with only a header yet.
            while lines and not lines[-1].strip():
                lines.pop()
            lines.append(line)
        else:
            pad = lines[anchor][:len(lines[anchor]) - len(lines[anchor].lstrip())]
            lines.insert(anchor, pad + line)
        changed = "added"

    session = backup.BackupSession(note=f"bind {found.name} to {keys.label(binding)}")
    session.add(config.path)
    body_text = cfglang.restore_newlines(chr(10).join(lines), config.document.newline,
                                         config.document.trailing_newline)
    cfglang.write_config_text(config.path, body_text, config.document.encoding)
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)

    return {"name": found.name, "entry": found.entry, "binding": binding,
            "label": keys.label(binding), "file": target_file,
            "action": changed, "backup": session.stamp}


def _cfg_save(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write an edited config file back, after backing the original up.

    The path has to be one the scan already found, so this cannot be pointed at
    anything outside the chosen folder. The file's own line ending and encoding
    are put back before writing: the browser hands over text with plain
    newlines, and writing those into a CRLF file would change every line in it.

    The new text is parsed first and its problems reported, but a file that
    still has problems is written anyway when asked -- it is the user's config,
    and refusing to save half-finished work would be worse than saying what is
    wrong with it.
    """
    from . import cfgscan, fileio

    result = getattr(state, "cfg_scan", None)
    if result is None:
        return {"ok": False, "error": "scan a configuration folder first"}

    wanted = str(body.get("path") or "")
    config = next((c for c in result.files.values() if c.relative == wanted), None)
    if config is None:
        return {"ok": False, "error": f"{wanted} is not part of the scan"}
    if "text" not in body:
        return {"ok": False, "error": "no text to save"}

    text = str(body["text"])
    newline = config.document.newline
    # The browser hands back plain newlines; cfglang puts the file's own
    # ending back, because writing LF into a CRLF file would rewrite every
    # line in it and show up as a change to the whole file.
    body_text = cfglang.restore_newlines(
        text, newline, config.document.trailing_newline)

    encoding = "utf-8" if body.get("convert_utf8") else config.document.encoding
    try:
        encoded = body_text.encode(encoding)
    except UnicodeEncodeError:
        return {"ok": False, "needs_encoding": True,
                "error": f"This edit contains characters {encoding} cannot store. The original is unchanged. Save as UTF-8 to keep them."}
    before = config.path.read_bytes()
    expected = str(body.get("revision") or config.revision or fileio.digest(before))
    if fileio.digest(before) != expected:
        return {"ok": False, "conflict": True, "revision": fileio.digest(before),
                "current_text": before.decode(config.document.encoding, errors="replace"),
                "error": "The file changed since you opened it. Your draft was kept; compare it with the current file before saving."}
    if encoded == before:
        return {"path": wanted, "written": False, "note": "nothing changed"}

    # Problems the tokeniser finds are attached to the line they occur on,
    # not to the document, so the document's own list is nearly always empty --
    # reading only that missed every unterminated quote.
    parsed = cfglang.parse(body_text, wanted)
    found = list(parsed.issues)
    for line in parsed.lines:
        found.extend(line.issues)
    issues = [
        {"line": i.line, "severity": i.severity.name.lower(),
         "message": i.message, "code": i.code}
        for i in sorted(found, key=lambda i: i.line)
    ]
    errors = sum(1 for i in found if i.severity.name == "ERROR")
    if errors and not body.get("force"):
        return {"ok": False, "needs_confirm": True, "errors": errors,
                "issues": issues,
                "error": f"that would leave {errors} syntax error(s) in the file"}

    with fileio.LOCK:
        session = backup.BackupSession(note=f"edited {wanted}")
        session.add(config.path)
        try:
            fileio.write_bytes(config.path, encoded, expected=expected)
        except fileio.RevisionConflict as exc:
            return {"ok": False, "conflict": True, "error": str(exc)}
    backup.prune()

    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return {
        "path": wanted,
        "written": True,
        "backup": session.stamp,
        "bytes": len(encoded),
        "revision": fileio.digest(encoded),
        "issues": issues,
        "errors": errors,
    }


def _ingame_watcher(state: State):
    """The background watcher for the account in use, started once.

    Nothing polls CS2 while it runs -- the game only writes these files as it
    shuts down, so the watcher waits for the timestamps to move and then reads.
    """
    from . import gamewatch

    if state.ingame is not None:
        return state.ingame
    state.refresh()
    try:
        user = state.user_for(None)
    except steam.SteamError:
        return None
    folder = user.video_cfg.parent
    if not folder.is_dir():
        return None
    watcher = gamewatch.Watcher(folder, user.account_id, on_found=_ingame_found)
    watcher.start()
    state.ingame = watcher
    return watcher


_APP_STATE: Dict[str, Any] = {}


def _without_app_binds(payload: Dict[str, Any]) -> Dict[str, Any]:
    """A finding without the key changes the player's own configs make on
    their own (profiles, scripts, the apply key). Reads the scanned config
    files once per finding; the game only writes these files when it quits."""
    from . import history

    state = _APP_STATE.get("state")
    result = getattr(state, "cfg_scan", None) if state is not None else None
    if result is None:
        return payload
    pairs, aliases = _app_bind_sets(result)
    return history.drop_app_binds(payload, pairs, aliases)


def _app_bind_sets(result):
    """Every (key, command) the player's own config files can put on a key,
    binds inside scripts included, and every script name they define."""
    from . import history

    texts = []
    paths = [c.path for c in result.files.values()]
    try:
        from . import cfgscan
        paths.append(Path(result.cfg_root) / cfgscan.active_layout_path(result))
    except Exception:
        pass
    for extra in Path(result.cfg_root).glob("cs2cfg_*.cfg"):
        paths.append(extra)
    for path in paths:
        try:
            texts.append(Path(path).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            continue
    return history.app_binds(texts)


def _ingame_found(account_id: str, payload: Dict[str, Any]) -> None:
    """A finding from CS2's own files goes straight into the change history.

    The review window is asked for here only when the game is already gone;
    while it runs, the session watcher asks the moment it closes.
    """
    from . import history, sessionwatch

    payload = _without_app_binds(payload)
    if not payload.get("count"):
        return
    history.add_game_finding(account_id, payload)
    if not sessionwatch.game_running():
        history.request_review()


def _ingame(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """What has changed in CS2's own settings since we last looked.

    CS2 writes these files when it shuts down, so this is meaningful after a
    session rather than during one. Reads only; the baseline it compares
    against lives in this application's data directory.
    """
    from . import gamewatch

    state.refresh()
    user = state.user_for(body.get("account"))
    folder = user.video_cfg.parent
    if not folder.is_dir():
        return {"ok": False, "error": f"no CS2 settings folder for {user.label}"}

    watcher = _ingame_watcher(state)
    found = watcher.pending if watcher else None
    if found and not body.get("recheck"):
        found = dict(found)
        found["account"] = user.account_id
        found["auto"] = True
        found["running"] = window.find_game_window("cs2.exe") is not None
        return found

    now = gamewatch.take(folder)
    baseline = gamewatch.load_baseline(user.account_id)
    if baseline is None:
        # Nothing to compare with yet. Record where things stand so the next
        # session has a starting point, and say so rather than inventing a diff.
        gamewatch.save_baseline(user.account_id, now)
        return {"account": user.account_id, "first_run": True, "count": 0,
                "sources": {}, "missing": now.missing,
                "note": "Recorded how your settings look now. Changes you make "
                        "in-game from here on will be listed after each session."}

    changes = gamewatch.without_app_owned(gamewatch.compare(
        baseline, now, include_machine=bool(body.get("include_machine"))))
    payload = gamewatch.as_dict(changes, baseline, now)
    payload["account"] = user.account_id
    payload["running"] = window.find_game_window("cs2.exe") is not None
    return payload


def _brightness_scan(state: State, account: Optional[str]):
    """The scanned config for brightness, read now if the page never asked.

    The launcher often sits in the tray without its Config tab opened; the
    folder is remembered per Steam account.
    """
    held = getattr(state, "cfg_scan", None)
    if held is not None:
        return held
    from . import cfgscan
    from .cli import load_prefs

    folder = str(profiles.ui_for(load_prefs(), account).get("cfg_folder") or "")
    if not folder or not Path(folder).is_dir():
        return _map_scan(state)
    try:
        state.cfg_scan = cfgscan.scan(Path(folder))
    except Exception:
        return None
    return state.cfg_scan


def _brightness_user(state: State):
    state.refresh()
    return state.user_for(_active_account(state))


def _brightness_check(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Asked when the window gets focus and after CS2 closes: is there a
    brightness changed in the game that the config would put back?"""
    from . import brightness

    user = _brightness_user(state)
    running = steam.cs2_running_recent(4.0)
    found = brightness.check(user.account_id, user.video_cfg.parent,
                             _brightness_scan(state, user.account_id), running)
    found["account"] = user.account_id
    found["running"] = running
    return found


def _brightness_answer(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Save (only on yes) or remember the no, for one offered change."""
    from . import brightness, cfgscan

    user = _brightness_user(state)
    key = str(body.get("key") or "")
    if not body.get("save"):
        brightness.decline(user.account_id, key)
        brightness.notify("answered")
        return {"saved": False}

    result = _brightness_scan(state, user.account_id)
    running = steam.cs2_running_recent(4.0)
    found = brightness.check(user.account_id, user.video_cfg.parent, result, running)
    if found.get("state") != "offer" or found.get("key") != key:
        return {"ok": False, "error": "the brightness changed again; look again in a moment"}
    target, config, text = brightness.write(result, found["to"])
    session = backup.BackupSession(note="kept brightness changed in CS2")
    session.add(config.path)
    cfglang.write_config_text(config.path, text, config.document.encoding)
    brightness.accepted(user.account_id, found["to"])
    brightness.notify("answered")
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return {"saved": True, "file": target, "value": found["to"],
            "percent": found.get("to_pct")}

def brightness_now() -> Dict[str, Any]:
    """For the desktop window: the brightness offer right now, if any.

    Same answer the page gets from /api/brightness/check, without a request.
    """
    state = _APP_STATE.get("state")
    if state is None:
        return {"state": "none"}
    with state.lock:
        return _brightness_check(state, {})


def _ingame_ack(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Accept the current settings as the new starting point."""
    from . import gamewatch

    state.refresh()
    user = state.user_for(body.get("account"))
    folder = user.video_cfg.parent
    if not folder.is_dir():
        return {"ok": False, "error": f"no CS2 settings folder for {user.label}"}
    gamewatch.save_baseline(user.account_id, gamewatch.take(folder))
    watcher = _ingame_watcher(state)
    if watcher:
        watcher.clear()
    return {"account": user.account_id, "count": 0, "sources": {},
            "note": "Marked as seen."}


# Which of CS2's own changes the app can keep or put back, and how. Key
# binds and in-game settings go into the player's config; picture quality
# goes into cs2_video.txt (only ever written with the game closed).
_RESOLVABLE = {"Key binds", "In-game settings", "Picture quality"}


def _ingame_resolve(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Answer the changes made inside CS2 during the last session.

    For each change the player says Keep or Put back. Either way the answer
    is written into the player's own config, because the config runs at every
    launch: a key changed in the game's menu and not written down would be
    undone by the next launch anyway. Put back writes the value from before
    the session, so the next launch and the apply key both bring it back.
    """
    found = _ingame(state, {"account": body.get("account")})
    if not found or found.get("first_run") or not found.get("count"):
        _ingame_ack(state, {"account": body.get("account")})
        return {"ok": True, "kept": 0, "put_back": 0, "problems": []}
    if found.get("running"):
        return {"ok": False, "error": "Close CS2 first. It saves its settings when it quits."}

    wanted = {}
    for item in body.get("choices") or []:
        if isinstance(item, dict):
            wanted[(str(item.get("source")), str(item.get("key")))] = (
                "back" if item.get("choice") == "back" else "keep")

    items = []
    for source, changes in (found.get("sources") or {}).items():
        for change in changes:
            key = str(change.get("key") or "")
            items.append({**change, "source": source, "key": key,
                          "choice": wanted.get((source, key), "keep")})
    kept, put_back, problems = _game_write(state, body.get("account"), items)
    _ingame_ack(state, {"account": body.get("account")})
    return {"ok": True, "kept": kept, "put_back": put_back, "problems": problems}


def _game_write(state: State, account: Any,
                items: List[Dict[str, Any]]) -> Tuple[int, int, List[str]]:
    """Write CS2-menu changes into the player's config, kept or put back.

    Each item has source, key, was, now and choice ("keep" or "back").
    Returns (kept, put back, problems).
    """
    from . import defaults as keydefaults

    kept, put_back, problems = 0, 0, []
    settings: List[Dict[str, Any]] = []
    for change in items:
        source = str(change.get("source") or "")
        if source not in _RESOLVABLE:
            continue
        key = str(change.get("key") or "")
        choice = "back" if change.get("choice") == "back" else "keep"
        value = change.get("was") if choice == "back" else change.get("now")
        if source == "Key binds":
            binding = keydefaults.normalise(key)
            if state.cfg_scan is None:
                continue
            if value is None or not str(value).strip():
                answer = _cfg_bind(state, {"binding": binding, "unbind": True, "force": True})
                if not answer.get("ok") and "not bound" in str(answer.get("error", "")):
                    answer = {"ok": True}
            else:
                answer = _cfg_bind(state, {"binding": binding, "command": str(value),
                                           "force": True})
            if not answer.get("ok"):
                problems.append(f"{key}: {answer.get('error')}")
                continue
        elif value is None:
            # A setting that did not exist before cannot be "put back" to
            # anything; one the game dropped is simply left to the game.
            continue
        else:
            settings.append({"name": key, "value": str(value),
                             **({"source": "video"} if source == "Picture quality" else {})})
        if choice == "back":
            put_back += 1
        else:
            kept += 1

    if settings and state.cfg_scan is not None:
        answer = _cfg_settings_apply(state, {"changes": settings,
                                             "account": account})
        if not answer.get("ok"):
            problems.append(str(answer.get("error")))
    return kept, put_back, problems


def _history(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """The change history, newest first. ``waiting`` limits it to the ones
    still to be answered, which is what the review window shows."""
    from . import history, sessionwatch

    found = history.waiting() if body.get("waiting") else history.entries()
    waiting = sum(1 for e in found if e["status"] == history.WAITING)
    return {"entries": found, "waiting": waiting,
            "game_running": sessionwatch.game_running()}


def _history_answer(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Keep or Put back, for one change, one line of a change, or many.

    Body: {"answers": [{"id": entry or line id, "choice": "keep"|"back",
    "force": bool}]} -- or a single {"id", "choice"}.
    """
    from . import cfgscan, history, sessionwatch

    answers = body.get("answers")
    if not isinstance(answers, list):
        answers = [body]
    running = sessionwatch.game_running()
    done, problems, conflicts = 0, [], []
    by_entry = {e["id"]: e for e in history.entries(200)}
    game_writes: Dict[str, List[Dict[str, Any]]] = {}

    for answer in answers:
        if not isinstance(answer, dict):
            continue
        target = str(answer.get("id") or "")
        choice = history.BACK if answer.get("choice") == "back" else history.KEPT
        entry_id, _, line = target.partition("#")
        entry = by_entry.get(entry_id)
        if entry is None:
            problems.append("That change is no longer in the history.")
            continue

        if entry["kind"] == "app":
            if running and any(i.get("file") == "cs2_video.txt" for i in entry["items"]):
                problems.append(f"{entry['title']}: close CS2 first. It rewrites its "
                                "picture settings when it quits.")
                continue
            with backup.marked("answer"):
                result = history.swing(entry_id.split(":", 1)[1], choice,
                                       force=bool(answer.get("force")))
            if result.get("ok"):
                done += 1
            elif result.get("conflict"):
                conflicts.append({"id": entry_id, "title": entry["title"],
                                  "error": result.get("error")})
            else:
                problems.append(f"{entry['title']}: {result.get('error')}")
            continue

        # Changes made outside the app: answered line by line.
        lines = [i for i in entry["items"] if not line or i["id"] == target]
        event = history.event(entry_id) or {}
        raw_items = event.get("items") or []
        for item in lines:
            index = int(item["id"].rsplit("#", 1)[1])
            if choice == history.BACK and not item["can_put_back"]:
                if not line:
                    continue        # "put all of it back": the rest is done
                if entry["kind"] == "nvidia":
                    problems.append(f"{item['what']}: change it back in the NVIDIA app. "
                                    "This app only reads NVIDIA settings for now.")
                else:
                    problems.append(f"{item['what']}: this one can't be put back from here.")
                continue
            if (entry["kind"] == "nvidia" and choice == history.BACK
                    and index < len(raw_items)):
                from . import nvwatch

                written = nvwatch.put_back(raw_items[index])
                if not written.get("ok"):
                    problems.append(f"{item['what']}: " + str(
                        written.get("error") or "the NVIDIA setting could not be written."))
                    continue
            if entry["kind"] == "game" and index < len(raw_items):
                if running and raw_items[index].get("source") == "Picture quality":
                    problems.append(f"{item['what']}: close CS2 first.")
                    continue
                game_writes.setdefault(event.get("account", ""), []).append(
                    {**raw_items[index], "choice": "back" if choice == history.BACK else "keep"})
            history.set_answer(item["id"], choice)
            done += 1

    for account, items in game_writes.items():
        with backup.marked("answer"):
            _kept, _back, trouble = _game_write(state, account or None, items)
        problems.extend(trouble)
    if game_writes and state.ingame is not None:
        state.ingame.clear()

    result = getattr(state, "cfg_scan", None)
    if result is not None and done:
        try:
            state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
        except Exception:
            pass
    left = len(history.waiting())
    if not left:
        history.review_done()
    return {"ok": not problems and not conflicts, "done": done, "problems": problems,
            "conflicts": conflicts, "waiting": left,
            **({"error": problems[0]} if problems and not conflicts else {})}


def _history_later(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Close the review window without answering. Nothing is lost: the
    changes stay waiting on Settings, Editing."""
    from . import history

    history.review_done()
    return {"waiting": len(history.waiting())}


def _history_review(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Bring the review window up now, if anything is waiting."""
    from . import history

    return {"shown": history.request_review()}


def _play_fix(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Put the stretch and resolution back while the game is running.

    Windows takes the desktop mode back on its own -- it is set temporarily so
    a crash cannot strand the desktop -- and when it does, the game keeps its
    window size but stops filling the screen. This re-asserts only what has
    drifted, so pressing it when nothing is wrong costs nothing and does not
    disturb the game.
    """
    from . import launcher, window

    found = window.find_game_window(launcher.GAME_PROCESS)
    if found is None:
        return {"ok": False, "error": "CS2 is not running, so there is nothing to fix"}

    # The size the running session was launched at, or failing that whatever
    # the game's own video settings ask for.
    watcher = state.launch
    if watcher is not None and getattr(watcher, "width", 0):
        width, height, refresh = watcher.width, watcher.height, watcher.refresh
    else:
        state.refresh()
        user = state.user_for(None)
        video = steam.read_video_cfg(user) if user else {}
        width = int(video.get("setting.defaultres") or 0)
        height = int(video.get("setting.defaultresheight") or 0)
        refresh = 0
        if not width or not height:
            return {"ok": False,
                    "error": "could not work out the resolution to restore; "
                             "launch through Play once so it is known"}

    before = window.check_stretch(width, height, launcher.GAME_PROCESS)
    result = window.repair_stretch(width, height, launcher.GAME_PROCESS, refresh)
    return {
        "target": f"{width}x{height}",
        "repaired": result["repaired"],
        "actions": result["actions"],
        "was_ok": bool(before["mode_ok"] and before["window_ok"]),
    }


def _gpu(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Driver profile, per-monitor display modes and scaling. Reads only."""
    from . import displays, nvidia, scaling

    return {"nvidia": nvidia.as_dict(nvidia.probe(("cs2.exe", "csgo.exe"))),
            "displays": displays.summary(),
            "scaling": scaling.summary()}


def _display_fill(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Stop a stretched mode being letterboxed down the sides.

    Without ``apply`` the change is only validated against the driver, so the
    page can say whether it would be accepted without changing anything. With
    ``persist`` it is written into the driver's own store and outlives the
    session; without, it lasts until something sets it back -- which is what a
    launch does, since it restores the scaling along with the desktop mode.
    """
    from . import scaling

    raw = body.get("display_id")
    display_id = None
    if raw not in (None, ""):
        try:
            display_id = int(raw, 0) if isinstance(raw, str) else int(raw)
        except (TypeError, ValueError):
            raise ValueError("display_id must be a number")
    return scaling.ensure_fill(display_id, apply=bool(body.get("apply")),
                               persist=bool(body.get("persist")))


def _display_refresh(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Move one screen to another refresh rate it already offers.

    A display mode, not a driver setting, so it works on any GPU. Without
    ``apply`` the mode is only tested, and the rate in use beforehand comes
    back either way so the page can offer to undo it.
    """
    from . import displays

    device = str(body.get("device") or "")
    try:
        refresh = int(body.get("refresh"))
    except (TypeError, ValueError):
        raise ValueError("refresh must be a whole number of Hz")
    if not device:
        raise ValueError("which display?")
    return displays.set_refresh(device, refresh, apply=bool(body.get("apply")),
                                force=bool(body.get("force")))


def _aim_match(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Stretched picture: read screen, game size and mouse values, suggest m_yaw/m_pitch.

    The page may override what could not be read (or was read wrong): the
    screen shape, the game size, whether the picture fills, and the DPI.
    """
    from . import aimmatch
    from .cli import load_prefs
    from .mouse import read_settings

    running = steam.cs2_running()
    video, convars = {}, {}
    try:
        state.refresh()
        user = state.user_for(_active_account(state))
        video = steam.read_video_cfg(user)
        convars = aimmatch.read_convars(user.video_cfg.parent / "cs2_user_convars_0_slot0.vcfg")
    except steam.SteamError:
        pass
    screen = aimmatch.screen_state(video, running)
    values = aimmatch.mouse_values(_rescan(state), convars)

    dpi = 0
    try:
        if not running:
            state.mouse.find()
        dpi = aimmatch.mouse_dpi(state.mouse.status(read_settings(load_prefs().get("ui"))))
    except Exception:  # noqa: BLE001 - no mouse the app can read
        pass
    dpi_from = "mouse" if dpi else None

    def pair(key):
        got = body.get(key)
        try:
            w, h = int(got[0]), int(got[1])
            return [w, h] if w > 0 and h > 0 else None
        except (TypeError, ValueError, IndexError, KeyError):
            return None

    native = pair("native") or screen["native"]
    game = pair("game") or screen["game"]
    fills = screen["fills"] if body.get("fills") is None else bool(body.get("fills"))
    if fills is None:
        fills = True              # stretching is why anyone opens this card
    if body.get("dpi"):
        try:
            dpi, dpi_from = int(body["dpi"]), "typed"
        except (TypeError, ValueError):
            pass

    out = {"ok": True, "screen": screen, "values": values, "dpi": dpi, "dpi_from": dpi_from,
           "native": native, "game": game, "fills": fills,
           "has_config": getattr(state, "cfg_scan", None) is not None}
    if native and game:
        out["suggest"] = aimmatch.suggest(
            native=tuple(native), game=tuple(game), fills=fills,
            sens=values["sensitivity"]["value"], yaw=values["m_yaw"]["value"],
            pitch=values["m_pitch"]["value"], y_scale=values["sensitivity_y_scale"]["value"],
            dpi=dpi)
    return out


def _aim_match_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write the chosen m_yaw/m_pitch into the config, then hand it to the apply key."""
    choice = body.get("choice")
    if choice not in ("keep_side", "keep_up", "reset"):
        return {"ok": False, "error": "Pick one of the suggestions first."}
    if getattr(state, "cfg_scan", None) is None:
        return {"ok": False, "error": "Choose your CS2 config folder in Settings first, so the app knows where to save this."}
    if choice == "reset":
        wanted = {"m_yaw": 0.022, "m_pitch": 0.022}
    else:
        found = _aim_match(state, body).get("suggest")
        if not found:
            return {"ok": False, "error": "The screen or game size is unknown, so there is nothing to work out yet."}
        wanted = {k: found[choice][k] for k in ("m_yaw", "m_pitch")}
    result = _cfg_settings_apply(state, {"changes": [
        {"name": k, "value": f"{v:.6f}".rstrip("0").rstrip("."), "source": "cfg"}
        for k, v in wanted.items()]})
    if not result.get("ok"):
        return result
    # The apply file catches up after the reply (_CONFIG_WRITERS).
    keys = []
    try:
        keys = _apply_keys(state.cfg_scan)
    except Exception:  # noqa: BLE001
        pass
    return {**_aim_match(state, body), "applied": result.get("applied"),
            "backup": result.get("backup"), "apply_keys": keys,
            "running": steam.cs2_running()}


def _quick_setup(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Simple mode's one button: picture, NVIDIA and aim feel in one go.

    Runs the same full apply the Launcher uses (CS2 picture and resolution,
    launch options, scaling, NVIDIA for CS2), then, when the picture is
    stretched and the axes do not match, the recommended aim fix that keeps
    turn distance ("keep_side"). Each part reports one plain line for the
    Simple page; a part that cannot run is skipped, never fatal to the rest.
    """
    intent = str(body.get("intent") or "balanced")
    if intent not in ("competitive", "balanced", "quality"):
        return {"ok": False, "error": "Pick Competitive, Balanced or Quality first."}
    parts = []

    try:
        applied = _apply(state, {**body, "intent": intent})
    except Exception as exc:  # noqa: BLE001 - reported as one line
        applied = {"ok": False, "error": str(exc)}
    steps = applied.get("steps") or []
    picture_ok = bool(applied.get("ok")) and not any(
        not s.get("ok") and not s.get("skipped") for s in steps
        if s.get("what") != "NVIDIA settings for CS2")
    parts.append({"part": "picture", "ok": picture_ok,
                  "text": "Picture and resolution set" if picture_ok else
                  (applied.get("error") or "Some picture settings could not be written")})

    nv = applied.get("nvidia")
    if nv is None:
        parts.append({"part": "nvidia", "ok": True, "skipped": True,
                      "text": "No NVIDIA card, nothing to set"})
    else:
        parts.append({"part": "nvidia", "ok": bool(nv.get("ok")),
                      "text": "NVIDIA set for CS2" if nv.get("ok") else
                      (nv.get("error") or "NVIDIA settings could not be written")})

    aim = {}
    try:
        aim = _aim_match(state, {})
    except Exception:  # noqa: BLE001 - no screen or mouse info
        aim = {}
    suggest = aim.get("suggest") or {}
    if not suggest:
        parts.append({"part": "aim", "ok": True, "skipped": True,
                      "text": "Screen size unknown, aim left as is"})
    elif suggest.get("matched"):
        parts.append({"part": "aim", "ok": True, "skipped": True,
                      "text": "Aim already feels the same both ways"})
    else:
        try:
            fixed = _aim_match_apply(state, {"choice": "keep_side"})
        except Exception as exc:  # noqa: BLE001
            fixed = {"ok": False, "error": str(exc)}
        parts.append({"part": "aim", "ok": bool(fixed.get("ok")),
                      "text": "Aim fixed for the stretched picture" if fixed.get("ok") else
                      (fixed.get("error") or "Aim fix could not be saved")})

    return {"ok": all(p["ok"] for p in parts), "intent": intent, "parts": parts,
            "running": steam.cs2_running()}


def _customres(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Screens, the main one, their rates, and resolutions already added."""
    from . import customres

    return customres.screens()


def _customres_create(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Add a resolution to the NVIDIA driver for one screen."""
    from . import customres

    try:
        width, height = int(body.get("width")), int(body.get("height"))
        refresh = int(body.get("refresh") or 0)
    except (TypeError, ValueError):
        raise ValueError("width, height and Hz must be whole numbers")
    if steam.cs2_running():
        return {"ok": False, "error": "Close CS2 first; the screen flickers once while this is made."}
    return customres.ensure(width, height, refresh, str(body.get("device") or "") or None)


def _backups(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    return {"ok": True, "sets": [
        {"stamp": s.stamp, "when": s.when, "note": s.note, "files": s.originals}
        for s in backup.list_sets()
    ]}


def _updater(state: State):
    """The update checker, started the first time anything asks for it.

    Starting it lazily rather than at import keeps the command line free of a
    background thread it has no use for, and means a user who never opens the
    window never talks to GitHub.
    """
    from . import updates

    if state.updates is not None:
        return state.updates

    from .cli import load_prefs

    ui = load_prefs().get("ui", {})
    checker = updates.Checker(
        auto_download=bool(ui.get("update_auto_download")),
        # On unless turned off: a launcher that silently stops looking is how
        # people end up six releases behind without knowing it.
        auto_check=bool(ui.get("update_auto_check", True)),
        skip=str(ui.get("update_skip") or ""),
    )
    checker.start()
    state.updates = checker
    return checker


class _DemoJob:
    """One demo download, running where it cannot hold up the page.

    A demo is a few hundred megabytes, so this is a background thread with a
    progress figure the page polls, in the same shape as the launch watcher
    and the updater. One at a time: two of these would race for the same
    replay folder and neither would be the one you asked for.
    """

    def __init__(self, found: Dict[str, Any], target: "Path",
                 source: Optional["Path"] = None) -> None:
        self.found = found
        self.target = target
        # When set, the demo is already on disk -- downloaded by the browser --
        # and this is a decompress-and-move rather than a network fetch.
        self.source = source
        self.done = False
        self.error = ""
        self.seen = 0
        self.total = 0
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True,
                                        name="cs2cfg-demo")

    def start(self) -> None:
        self._thread.start()

    def cancel(self) -> None:
        self._stop.set()

    @property
    def active(self) -> bool:
        return self._thread.is_alive()

    def _run(self) -> None:
        from . import demos

        try:
            if self.source is not None:
                demos.adopt(self.source, self.found["match_id"], self.target.parent,
                            self.found, progress=self._progress)
            else:
                demos.download(self.found["url"], self.target,
                               progress=self._progress,
                               cancelled=self._stop.is_set)
        except demos.Cancelled:
            self.error = "cancelled"
        except Exception as exc:
            self.error = str(exc)
        finally:
            self.done = True

    def _progress(self, seen: int, total: int) -> None:
        self.seen, self.total = seen, total

    def as_dict(self) -> Dict[str, Any]:
        return {"active": self.active, "done": self.done, "error": self.error,
                "seen": self.seen, "total": self.total,
                "name": self.target.name, "match": self.found.get("match_id", ""),
                "map": self.found.get("map", ""),
                "importing": self.source is not None}


def _replays(state: State) -> Optional["Path"]:
    """The game's replay folder, or None if CS2 has not been found."""
    from . import demos

    state.refresh()
    if not state.cs2_install:
        return None
    return demos.replay_dir(state.cs2_install)


def _demos(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """What is on disk, and what a download in flight is doing. Read-only."""
    from . import demos
    from .cli import load_prefs

    folder = _replays(state)
    # Through ui_for, not prefs["ui"]: preferences are split into a machine
    # half and a per-account half, and these live in the account's.
    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {
        "ok": True,
        "folder": str(folder) if folder else "",
        "demos": demos.installed(folder) if folder else [],
        "picked": str(ui.get("demo_pick") or ""),
        "key": str(ui.get("demo_key") or "F9"),
        "job": state.demo.as_dict() if state.demo else None,
    }


def _demo_resolve(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Look up a pasted match link. Fetches nothing but the match details."""
    from . import demos

    try:
        found = demos.resolve(str(body.get("link") or ""))
    except demos.DemoError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, **found, "name": demos.local_name(found["match_id"], found)}


def _faceit(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Who you are on FACEIT, and your recent matches.

    Kept warm rather than fetched on every ask. The page polls this while it
    is open so a match finished mid-session turns up on its own, and a cache
    is what keeps that from becoming a request every second to somebody
    else's server. A refresh can still be forced when you want one now.
    """
    from . import demos
    from .cli import load_prefs, save_prefs

    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)

    # A nickname sent with the request is a new one being set.
    asked = str(body.get("nickname") or "").strip()
    if asked and asked != ui.get("faceit_nick"):
        profiles.remember(prefs, account, {"faceit_nick": asked, "faceit_id": ""})
        save_prefs(prefs)
        ui = profiles.ui_for(prefs, account)
        state.faceit = None

    # A FACEIT Data API key is this PC's, not the player's: kept out of sync.
    if "faceit_key" in body:
        prefs.setdefault("ui", {})["faceit_key"] = str(body.get("faceit_key") or "").strip()
        save_prefs(prefs)
        state.faceit = None
    key = str((prefs.get("ui") or {}).get("faceit_key")
              or os.environ.get("CS2CFG_FACEIT_KEY") or "").strip()

    nickname = str(ui.get("faceit_nick") or "")
    if not nickname:
        return {"ok": True, "linked": False}

    fresh = time.time()
    cached = state.faceit
    if cached and not body.get("force") and fresh - cached["when"] < 90:
        return {"ok": True, "linked": True, "cached": True, **cached["data"]}

    me = None
    try:
        known = str(ui.get("faceit_id") or "")
        me = demos.player(nickname)
        if me["player_id"] != known:
            profiles.remember(prefs, account, {"faceit_id": me["player_id"]})
            save_prefs(prefs)
        matches = demos.history(me["player_id"], int(body.get("size") or 20), key=key)
    except demos.DemoError as exc:
        # Keep showing the last good answer rather than blanking the list
        # because one poll failed.
        if cached:
            return {"ok": True, "linked": True, "stale": True,
                    "error": str(exc), **cached["data"]}
        # The profile came back even if the match list did not: show the
        # name and ELO rather than a blank "FACEIT player".
        out = {"ok": False, "linked": True, "error": str(exc), "needs_key": True,
               "hidden": isinstance(exc, demos.Hidden)}
        if me:
            out["player"] = me
        return out

    data = {"player": me, "matches": matches}
    state.faceit = {"when": fresh, "data": data}
    return {"ok": True, "linked": True, "cached": False, **data}


def _stats_store(state: State):
    from . import matchlog
    from .paths import user_data_dir

    if state.stats_store is None:
        state.stats_store = matchlog.Store(user_data_dir())
    return state.stats_store


def _stats_setup(state: State, install_finder, port: int) -> None:
    """Point CS2's stats feed at this app. No admin: it is a file in CS2's cfg.

    Rewritten only when it changed (a different port). CS2 reads it at start,
    so a CS2 already running picks it up from its next launch.
    """
    from . import matchlog
    from .cli import load_prefs
    from .paths import user_data_dir

    store = _stats_store(state)

    def save(row: Dict[str, Any]) -> None:
        store.add(row)
        # CS2's live feed cannot tell Premier from Competitive. Steam's match
        # history can, and lists a match a minute or two after it ends, so
        # read it again shortly after each recorded match.
        from . import steamweb

        if not steamweb.linked():
            return
        for delay in (120, 600):
            timer = threading.Timer(delay, lambda: _steam_history_start(state))
            timer.daemon = True
            timer.start()

    state.stats_recorder = matchlog.Recorder(save)
    state.stats_feed = (install_finder, port)
    _stats_cfg(state)


def _stats_cfg(state: State) -> None:
    """Write or remove CS2's game state feed file for this app.

    Needed when matches are recorded, and also when a map setup has to know
    which map the game is on.
    """
    from . import mapconfig, matchlog
    from .cli import load_prefs
    from .paths import user_data_dir

    feed = getattr(state, "stats_feed", None)
    if not feed:
        return
    install_finder, port = feed
    state.stats_on = load_prefs().get("ui", {}).get("cs2_stats_record", True) is not False
    try:
        held = mapconfig.load()
        wanted = state.stats_on or bool(held.get("setups") or held.get("app_setups"))
        install = install_finder()
        if not install:
            return
        if not wanted:
            matchlog.remove_cfg(install)
            return
        state.stats_token = matchlog.install_token(user_data_dir())
        matchlog.write_cfg(install, port, state.stats_token)
    except (OSError, ValueError):
        pass


def _stats_receive(state: State, raw: bytes) -> None:
    from . import matchlog

    payload = matchlog.parse_payload(raw, state.stats_token)
    # CS2 has read the feed file, so no restart is needed any more.
    state.stats_heard = True
    if state.stats_recorder is not None and getattr(state, "stats_on", True):
        state.stats_recorder.feed(payload)
    # Map setups follow the same feed: which map, or the main menu.
    try:
        from . import mapconfig

        watch = mapconfig.shared()
        if watch is not None:
            watch.feed(payload)
            from . import workshop

            workshop.feed(payload, watch)
    except Exception:
        pass                    # a map setup is never worth losing a match over


def _map_scan(state: State):
    """The collection as last read, or read now from the remembered folder.

    The app often runs in the tray without its page ever opening, and map
    setups still have to work then.
    """
    held = getattr(state, "cfg_scan", None)
    if held is not None:
        return held
    from . import cfgscan
    from .cli import load_prefs

    folder = str(load_prefs().get("ui", {}).get("cfg_folder") or "")
    if not folder or not Path(folder).is_dir():
        return None
    try:
        state.cfg_scan = cfgscan.scan(Path(folder))
    except OSError:
        return None
    return state.cfg_scan


def _map_capture_baseline(state: State) -> None:
    from . import defaults, gamewatch, mapconfig

    result = _map_scan(state)
    if result is None or mapconfig.load().get("needs_reset"):
        return
    bindings = defaults.load(getattr(state, "cs2_install", None))
    settings = {}
    if getattr(state, "steam_root", None) and state.users:
        snap = gamewatch.take(gamewatch.cfg_dir(state.steam_root, _active_account(state)))
        bindings.update(snap.values.get("Key binds") or {})
        settings.update(snap.values.get("Machine settings") or {})
        settings.update(snap.values.get("In-game settings") or {})
    mapconfig.remember_baseline(result, bindings, settings)


def _map_setup_start(state: State) -> None:
    from . import applynow, gamewatch, mapconfig

    def refresh(result) -> None:
        try:
            applynow.refresh(result)
        except Exception:
            pass

    mapconfig.start(lambda: _map_scan(state), refresh, capture=lambda: _map_capture_baseline(state))
    gamewatch.APP_OWNED.append(
        lambda change: mapconfig.app_owned_filter(_map_scan(state))(change))


def _map_setups(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    from . import mapconfig

    return mapconfig.summary(_rescan(state) or _map_scan(state))


def _map_setups_set(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Turn one config into a map setup (with its maps), or back off."""
    from . import applynow, mapconfig

    result = _rescan(state) or _map_scan(state)
    if "auto_press" in body:
        mapconfig.update({"auto_press": bool(body.get("auto_press"))})
        return mapconfig.summary(result)
    _map_capture_baseline(state)
    try:
        out = mapconfig.set_setup(result, str(body.get("file") or ""), bool(body.get("on")),
                                  [str(m) for m in body.get("maps") or []])
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    applynow.refresh(result)
    # The game state feed is what tells the app which map you are on.
    _stats_cfg(state)
    return out


def _workshop(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """The Workshop: settings, and the one button that starts a session."""
    from . import applynow, keys, mapconfig, steam, workshop

    result = _rescan(state) or _map_scan(state)
    action = str(body.get("action") or "")
    try:
        if action == "binds":
            items = []
            for item in body.get("binds") or []:
                if not isinstance(item, dict):
                    continue
                code = str(item.get("code") or item.get("key") or "")
                items.append({"key": keys.from_code(code) or code.lower(),
                              "action": str(item.get("action") or "")})
            workshop.set_binds(str(body.get("mode") or ""), items)
        elif action == "option":
            workshop.set_option(str(body.get("mode") or ""), str(body.get("option") or ""),
                                body.get("value"))
        elif action == "profile":
            workshop.set_profile(result, str(body.get("mode") or ""), str(body.get("file") or ""))
        elif action == "star":
            workshop.set_star(str(body.get("map") or ""), bool(body.get("on")))
        elif action == "upload":
            workshop.add_mode(str(body.get("name") or ""), str(body.get("text") or ""))
        elif action == "remove_mode":
            workshop.remove_mode(str(body.get("mode") or ""))
        elif action == "new_profile":
            # A Controls profile of its own, starting from CS2's default keys
            # (Edy's rule for new profiles); edited on the Controls tab.
            mode = str(body.get("mode") or "")
            held = workshop.load()
            if not workshop._known(held, mode):
                raise ValueError("Pick a mode.")
            name = "Workshop " + workshop.mode_name(held, mode).replace(" against bots", "")
            made = _cfg_layouts_create(state, {"name": name, "start": "defaults"})
            if not made.get("ok"):
                return made
            result = state.cfg_scan
            workshop.set_profile(result, mode, made["file"])
        elif action == "stop":
            workshop.stop(result)
            applynow.refresh(result)
        elif action == "start":
            running = steam.cs2_running()
            watch = mapconfig.shared()
            in_match = bool(running and watch is not None and watch.map_id)
            if running and watch is not None and watch.map_id and \
                    watch.map_id == (workshop.load().get("session") or {}).get("map"):
                return {"ok": False, "error": "You are already on the Workshop map."}
            _map_capture_baseline(state)
            out = workshop.start(result, str(body.get("mode") or ""),
                                 str(body.get("map") or ""), running, in_match)
            _stats_cfg(state)
            applynow.refresh(result)
            if out.get("launch"):
                launched = _play(state, {}, workshop_args=out["launch"])
                if not launched.get("ok"):
                    workshop.stop(result)
                    applynow.refresh(result)
                    return launched
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    return workshop.summary(result)


STEAM_HISTORY_EVERY = 3600   # re-read Steam's history at most hourly


def _steam_history_start(state: State) -> bool:
    from . import matchlog, steamhistory

    account = _active_account(state)
    steam64 = matchlog.account_to_steam64(account) if account else ""
    if not steam64:
        return False
    store = _stats_store(state)
    threading.Thread(target=steamhistory.sync, args=(steam64, store.add),
                     name="steam-history", daemon=True).start()
    return True


def _steam_hooks(state: State) -> None:
    """After the shared Steam sign-in, read the match history straight away."""
    from . import steamweb

    def cloud_too() -> None:
        state._cloud_quiet_tried = False
        _cloud_quietly(state)

    steamweb.on_signed_in[:] = [lambda: _steam_history_start(state), cloud_too]


def _steam_state() -> Dict[str, Any]:
    from . import steamhistory, steamweb

    return {"linked": steamweb.linked(), "available": steamweb.available(),
            "signing_in": steamweb.signing_in, **steamhistory.status, "connection": _steam_connected()}


def _cloud_claim_later(state: State, started: Dict[str, Any]) -> None:
    """Finish a cloud sign-in on the app's side, without the page polling.

    The Steam window does the visible half; this collects the session once
    Steam hands back, then starts the settings sync straight away.
    """
    from . import cloud

    state._steam_login = started

    def run() -> None:
        try:
            answer = cloud.wait_for_login(
                started["state"], started["verifier"],
                should_stop=lambda: getattr(state, "_steam_login", None) is not started)
        except cloud.CloudError:
            return
        finally:
            if getattr(state, "_steam_login", None) is started:
                state._steam_login = None
        cloud.forget_me()
        if answer.get("ok", True) and cloud.signed_in():
            _sync_loop(state).nudge()

    threading.Thread(target=run, name="cloud-claim", daemon=True).start()


def _cloud_quietly(state: State) -> None:
    """Settings sync with nothing for the player to do.

    Once Steam is connected in the app, the app's own cloud signs in with
    that same Steam session in a hidden window. Tried once per launch; if it
    does not work the next "Connect Steam" covers it.
    """
    from . import cloud, cloudconfig, steamweb

    if getattr(state, "_cloud_quiet_tried", False):
        return
    if not (cloudconfig.configured() and steamweb.available() and steamweb.linked()):
        return
    if cloud.signed_in() or getattr(state, "_steam_login", None):
        return
    if steamweb.mark().get("cloud_off"):
        return  # signed out of the cloud on purpose, in Settings
    state._cloud_quiet_tried = True

    def run() -> None:
        try:
            started = cloud.begin_login("steam")
        except cloud.CloudError:
            return
        _cloud_claim_later(state, started)
        if not steamweb.quiet_openid(started["url"]):
            # Nothing came back: stop asking the cloud about it.
            if getattr(state, "_steam_login", None) is started:
                state._steam_login = None

    threading.Thread(target=run, name="cloud-quiet", daemon=True).start()


def _steam_connected() -> Dict[str, Any]:
    """The one Steam connection: Steam's website plus the app's cloud."""
    from . import cloud, cloudconfig, steamweb

    web = steamweb.linked()
    has_cloud = cloud.signed_in()
    configured = cloudconfig.configured()
    needs_steam = bool(configured and has_cloud and cloud.status().get("needs_steam"))
    return {"web": web, "cloud": has_cloud, "needs_steam": needs_steam,
            "cloud_configured": configured,
            "connected": web and (not configured or (has_cloud and not needs_steam))}


def _steam_connect(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Connect Steam once: match history, settings sync and anything else.

    One Steam window. When the app's cloud is not signed in yet, the window
    opens on Steam's OpenID page for it: signing in there also signs Steam's
    website in for the app, so both are done in one go. When only the
    website half is missing, Steam's own login page is shown instead.
    """
    from . import cloud, cloudconfig, steamweb

    if not steamweb.available():
        return {**_steam_state(), "ok": False,
                "error": "Open the app's own window to connect Steam."}
    _steam_hooks(state)
    steamweb.mark({"cloud_off": False})
    connection = _steam_connected()
    if getattr(state, "_steam_login", None):
        if steamweb.signing_in:
            return {"ok": True, "waiting": True, **_steam_state()}
        state._steam_login = None  # its window was closed: start again
    if cloudconfig.configured() and (not connection["cloud"] or connection["needs_steam"]):
        try:
            started = cloud.begin_login("steam", link=connection["needs_steam"])
        except cloud.CloudError:
            started = None
        if started and steamweb.sign_in(started["url"]):
            _cloud_claim_later(state, started)
            return {"ok": True, "opened": True, **_steam_state()}
    if not steamweb.linked():
        if not steamweb.sign_in():
            return {**_steam_state(), "ok": False,
                    "error": "Open the app's own window to connect Steam."}
        return {"ok": True, "opened": True, **_steam_state()}
    return {"ok": True, "opened": False, **_steam_state()}


def _stats_steam(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Past CS2 matches from Steam. ``action``: signin, sync or status."""
    from . import steamweb

    action = str(body.get("action") or "status")
    if action == "signin":
        _steam_hooks(state)
        if not steamweb.sign_in():
            return {"ok": False, "error": "Open the app's own window to sign in to Steam.",
                    **_steam_state()}
    elif action == "sync" and not _steam_history_start(state):
        return {"ok": False, "error": "Steam account not found", **_steam_state()}
    elif action == "status":
        _cloud_quietly(state)
    return {"ok": True, **_steam_state()}


def _stats(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """FACEIT and CS2 matches as one list, filtered by ``source``.

    FACEIT comes through the same cached call the FACEIT tab already polls, so
    asking for the combined list costs FACEIT nothing extra. CS2 matches are
    the ones recorded on this PC for the account on screen.
    """
    from . import matchlog

    source = str(body.get("source") or "all").lower()
    faceit = _faceit(state, {"force": bool(body.get("force"))})
    account = _active_account(state)
    steam64 = matchlog.account_to_steam64(account) if account else ""
    cs2 = _stats_store(state).matches(steam64) if steam64 else []
    out = matchlog.combined(faceit.get("matches") or [], cs2, source)
    return {
        "ok": True,
        **out,
        "faceit": {k: faceit.get(k) for k in ("linked", "player", "error", "stale", "needs_key")
                   if k in faceit},
        "cs2": {"recording": bool(state.stats_token) and getattr(state, "stats_on", True),
                "heard": bool(getattr(state, "stats_heard", False))},
        "steam": _stats_steam_auto(state),
    }


def _stats_steam_auto(state: State) -> Dict[str, Any]:
    """Keep Steam's history fresh on its own once it has been linked."""
    from . import steamhistory, steamweb

    st = steamhistory.status
    if steamweb.linked() and steamweb.available() and st["state"] != "reading" \
            and time.time() - float(st.get("updated") or 0) > STEAM_HISTORY_EVERY:
        _steam_history_start(state)
    return _steam_state()


def _faceit_forget(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Stop following an account."""
    from .cli import load_prefs, save_prefs

    prefs = load_prefs()
    profiles.remember(prefs, _active_account(state),
                      {"faceit_nick": "", "faceit_id": ""})
    save_prefs(prefs)
    state.faceit = None
    return {"ok": True, "linked": False}


def _demo_identities(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import demos
    try:
        return {"ok": True, **demos.identities(str(body.get("link") or ""))}
    except demos.DemoError as exc:
        return {"ok": False, "error": str(exc)}


def _demo_stats(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """The scoreboard for a pasted match. Independent of the demo.

    Stats outlive the demo file, so this answers even when the download does
    not -- which is the common case for anything more than a few weeks old.
    """
    from . import demos

    from . import encounters
    from .paths import user_data_dir

    try:
        board = demos.stats(str(body.get("link") or ""))
    except demos.DemoError as exc:
        return {"ok": False, "error": str(exc)}
    # Kept so "met before" can count this match again later without FACEIT.
    encounters.save_board(user_data_dir(), board)
    return {"ok": True, **board}


# ---------------------------------------------------------------------------
# One match, opened: everyone in it, and every other game you shared with them
# (cs2cfg.encounters), plus the kill duels a replay on this PC can tell
# (cs2cfg.duels). Replays are read in the background, once each.

_duel_lock = threading.Lock()
_duel_state: Dict[str, Any] = {"reading": False, "rosters": {}, "results": {}, "errors": set()}
_board_state: Dict[str, Any] = {"fetching": False, "tried": set()}
_replay_jobs: Dict[str, Dict[str, Any]] = {}


def _all_matches(state: State) -> Tuple[List[Dict[str, Any]], str, str]:
    """Every known match (CS2 + FACEIT), my SteamID64 and my FACEIT id."""
    from . import matchlog

    account = _active_account(state)
    steam64 = matchlog.account_to_steam64(account) if account else ""
    cs2 = _stats_store(state).matches(steam64) if steam64 else []
    cached = (state.faceit or {}).get("data") or {}
    faceit = list(cached.get("matches") or [])
    me = str(((cached.get("player") or {}).get("player_id")) or "")
    rows = [{**m, "source": "cs2"} for m in cs2] + \
        [{**m, "source": "faceit"} for m in faceit if m.get("source") != "cs2"]
    return rows, steam64, me


def _duels_scan(state: State, steam64: str) -> None:
    """Read every replay on this PC once (cached on disk) in the background."""
    from . import demos, duels
    from .paths import user_data_dir

    folder = _replays(state)
    on_disk = demos.installed(folder) if folder else []
    with _duel_lock:
        todo = [d for d in on_disk if d["path"] not in _duel_state["results"]
                and d["path"] not in _duel_state["errors"]]
        if not todo or _duel_state["reading"] or not steam64:
            return
        _duel_state["reading"] = True

    def run():
        try:
            for d in todo:
                try:
                    got = duels.read(Path(d["path"]), steam64, user_data_dir())
                except (OSError, duels.DuelError):
                    with _duel_lock:
                        _duel_state["errors"].add(d["path"])
                    continue
                with _duel_lock:
                    _duel_state["results"][d["path"]] = got
                    _duel_state["rosters"][d["path"]] = set(got.get("players") or {})
        finally:
            with _duel_lock:
                _duel_state["reading"] = False

    threading.Thread(target=run, name="duels", daemon=True).start()


def _boards_warm(rows: List[Dict[str, Any]]) -> None:
    """Fetch FACEIT scoreboards not kept yet, slowly, so old games count."""
    from . import demos, encounters
    from .paths import user_data_dir

    data = user_data_dir()
    todo = [str(m.get("match_id")) for m in rows if m.get("source") == "faceit"
            and str(m.get("match_id")) not in _board_state["tried"]
            and encounters.load_board(data, str(m.get("match_id"))) is None][:30]
    if not todo or _board_state["fetching"]:
        return
    _board_state["fetching"] = True

    def run():
        try:
            for found in todo:
                _board_state["tried"].add(found)
                try:
                    encounters.save_board(data, demos.stats(found))
                except demos.DemoError:
                    pass
                time.sleep(1.5)
        finally:
            _board_state["fetching"] = False

    threading.Thread(target=run, name="faceit-boards", daemon=True).start()


def _match_duels(rows: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    from . import encounters

    with _duel_lock:
        results = dict(_duel_state["results"])
        rosters = dict(_duel_state["rosters"])
    on_disk = [{"name": Path(p).name, "path": p} for p in results]
    out = {}
    for m in rows:
        path = encounters.replay_for(m, on_disk, rosters)
        if path and results.get(path, {}).get("found_me"):
            out[f"{m.get('source')}:{m.get('match_id')}"] = results[path]
    return out


def _stats_match(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Everything for one opened match card."""
    from . import demos, encounters
    from .paths import user_data_dir

    source = "cs2" if body.get("source") == "cs2" else "faceit"
    found = str(body.get("match_id") or "")
    rows, steam64, me = _all_matches(state)
    match = next((m for m in rows if m["source"] == source and str(m.get("match_id")) == found), None)
    if match is None:
        return {"ok": False, "error": "Match not found"}
    data = user_data_dir()
    board = None
    if source == "faceit":
        board = encounters.load_board(data, found)
        if board is None:
            try:
                board = demos.stats(found)
            except demos.DemoError as exc:
                board = {"error": str(exc)}
        if board.get("teams") and not board.get("faces"):
            # Avatars and Steam accounts come from FACEIT's match roster.
            try:
                faces = {p["player_id"]: p for t in demos.identities(found).get("teams") or []
                         for p in t.get("players") or []}
            except demos.DemoError:
                faces = {}
            for t in board["teams"]:
                for p in t.get("players") or []:
                    face = faces.get(p.get("player_id")) or {}
                    p.setdefault("avatar", face.get("avatar") or "")
                    p.setdefault("steam64", face.get("steam64") or "")
            board["faces"] = bool(faces)
            encounters.save_board(data, board)
    _duels_scan(state, steam64)
    _boards_warm(rows)
    boards = {str(m.get("match_id")): encounters.load_board(data, str(m.get("match_id")))
              for m in rows if m["source"] == "faceit"}
    boards = {k: v for k, v in boards.items() if v}
    table = encounters.rosters(rows, boards, me)
    duels = _match_duels(rows)
    met = encounters.for_match(f"{source}:{found}", table, duels)
    job = _replay_jobs.get(found)
    return {"ok": True, "source": source, "match_id": found, "board": board, **met,
            "replay": {"url": bool(match.get("replay_url")), "has": met["has_replay"],
                       "job": dict(job) if job else None},
            "reading": _duel_state["reading"] or _board_state["fetching"]}


def _stats_rivals(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Across every game: who you meet most, toughest rivals, best partners."""
    from . import encounters
    from .paths import user_data_dir

    rows, steam64, me = _all_matches(state)
    data = user_data_dir()
    boards = {str(m.get("match_id")): encounters.load_board(data, str(m.get("match_id")))
              for m in rows if m["source"] == "faceit"}
    _duels_scan(state, steam64)
    table = encounters.rosters(rows, {k: v for k, v in boards.items() if v}, me)
    return {"ok": True, **encounters.rivals(table, _match_duels(rows))}


def _stats_player(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """One player's page: every game you shared, by map, duels, check sites."""
    from . import encounters
    from .paths import user_data_dir

    key = str(body.get("key") or "")
    rows, steam64, me = _all_matches(state)
    data = user_data_dir()
    boards = {str(m.get("match_id")): encounters.load_board(data, str(m.get("match_id")))
              for m in rows if m["source"] == "faceit"}
    table = encounters.rosters(rows, {k: v for k, v in boards.items() if v}, me)
    out = encounters.profile(key, table, _match_duels(rows))
    if not out["games"]:
        return {"ok": False, "error": "No games with this player"}
    return {"ok": True, **out}


def _stats_open(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Open a player's Steam or check-site page in the default browser."""
    from . import encounters

    url = encounters.link(str(body.get("site") or ""), str(body.get("steam64") or ""),
                          str(body.get("nickname") or ""))
    if not url:
        return {"ok": False, "error": "No page for this player"}
    return {"ok": _open_in_default_browser(url), "url": url}


def _stats_replay(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Download Steam's GOTV replay for one CS2 match, to read its duels."""
    from . import demos

    found = str(body.get("match_id") or "")
    rows, steam64, _me = _all_matches(state)
    match = next((m for m in rows if m["source"] == "cs2" and str(m.get("match_id")) == found), None)
    url = str((match or {}).get("replay_url") or "")
    folder = _replays(state)
    if not match or not url.lower().split("?")[0].endswith((".dem", ".dem.bz2")):
        return {"ok": False, "error": "No replay for this match"}
    if folder is None:
        return {"ok": False, "error": "CS2 not found on this PC"}
    if (_replay_jobs.get(found) or {}).get("state") == "downloading":
        return {"ok": True, "job": dict(_replay_jobs[found])}
    stamp = int(match.get("played_at") or 0)
    target = Path(folder) / f"steam_{stamp}.dem"
    job = _replay_jobs[found] = {"state": "downloading", "done": 0, "total": 0, "error": ""}

    def progress(done: int, total: int) -> None:
        job["done"], job["total"] = done, total

    def run():
        try:
            demos.download(url, target, progress=progress)
            job["state"] = "done"
            _duels_scan(state, steam64)
        except demos.DemoError as exc:
            job["state"], job["error"] = "failed", str(exc)

    threading.Thread(target=run, name="steam-replay", daemon=True).start()
    return {"ok": True, "job": dict(job)}


def _demo_utility(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Choose a local Premier match replay and read its utility stats."""
    from . import picker, replay_stats

    selected = picker.pick_replay()
    if not selected:
        return {"ok": True, "cancelled": True}
    try:
        return {"ok": True, **replay_stats.read(Path(selected))}
    except (OSError, replay_stats.ReplayError) as exc:
        return {"ok": False, "error": str(exc)}


def _demo_get(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Start downloading the demo for a pasted match link."""
    from . import demos

    if state.demo is not None and state.demo.active:
        return {"ok": False, "error": "a demo is already downloading"}

    folder = _replays(state)
    if folder is None:
        return {"ok": False, "error": "CS2's install was not found, so there is "
                                      "nowhere to put a demo"}
    try:
        found = demos.resolve(str(body.get("link") or ""))
    except demos.DemoError as exc:
        return {"ok": False, "error": str(exc)}

    target = folder / demos.local_name(found["match_id"], found)
    if target.exists() and not body.get("again"):
        return {"ok": True, "already": True, "name": target.name,
                "detail": "that match is already downloaded"}

    # A copy the browser already fetched beats fetching it again: it is local,
    # it is instant next to a 200 MB transfer, and FACEIT's CDN sits behind a
    # bot challenge that a plain HTTP client is not meant to get through.
    here = demos.waiting(found["match_id"])
    if here:
        state.demo = _DemoJob(found, target, source=Path(here["path"]))
        state.demo.start()
        return {"ok": True, "already": False, "importing": True,
                "source": here["name"], "job": state.demo.as_dict()}

    state.demo = _DemoJob(found, target)
    state.demo.start()
    return {"ok": True, "already": False, "job": state.demo.as_dict()}


def _demo_waiting(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Whether a demo for this match is sitting in Downloads. Read-only."""
    from . import demos

    found = demos.match_id(str(body.get("link") or ""))
    if not found:
        return {"ok": False, "error": "no match given"}
    folder = _replays(state)
    here = demos.waiting(found)
    return {"ok": True, "match_id": found, "waiting": here,
            "downloads": str(demos.downloads_dir()),
            "installed": bool(folder and (folder /
                              demos.local_name(found)).exists())}


def _demo_page(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Open the match's own download page in the real browser.

    The CDN answers a browser and challenges everything else, so the download
    itself belongs to the browser. This application's job starts again once
    the file has landed.
    """
    from . import demos

    found = demos.match_id(str(body.get("link") or ""))
    if not found:
        return {"ok": False, "error": "no match given"}

    # The demo itself when it can be resolved, because the browser is signed
    # in to FACEIT and the file simply downloads. The match room is the
    # fallback for when FACEIT will not say where the demo is -- then the
    # download button on the page is the way in.
    direct = ""
    try:
        candidate = demos.resolve(found).get("url") or ""
        # Only if it leads anywhere. The published address is regularly a host
        # with no DNS record, and sending a browser there just looks broken.
        if candidate and demos.reachable(candidate):
            direct = candidate
    except demos.DemoError:
        pass

    url = direct or demos.MATCH_PAGE.format(match_id=found)
    if not _open_in_default_browser(url):
        return {"ok": False, "url": url,
                "error": "could not open your browser; the link is above"}
    return {"ok": True, "url": url, "direct": bool(direct),
            "page": demos.MATCH_PAGE.format(match_id=found)}


def _open_in_default_browser(url: str) -> bool:
    """Open a link in whichever browser Windows is set to use.

    os.startfile hands the URL to the shell, which is the only way to be sure
    it lands in the browser the person actually uses. webbrowser.open is not:
    it keeps its own ordered list and will happily fall through to whatever
    else it found on the machine -- Edge, here -- if the default entry does
    not take. That matters because the whole point of opening a link here is
    that the browser is signed in to FACEIT, and a different browser is not.
    """
    import os
    import sys

    if sys.platform == "win32":
        try:
            os.startfile(url)  # noqa: S606 - a URL for the shell, not a command
            return True
        except OSError:
            pass
    try:
        import webbrowser

        return bool(webbrowser.open(url))
    except Exception:
        return False


def _demo_cancel(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    if state.demo is None or not state.demo.active:
        return {"ok": False, "error": "nothing is downloading"}
    state.demo.cancel()
    return {"ok": True}


def _demo_pick(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Put a demo on a key, and remember it as the one to launch into.

    The name is checked against what is actually in the replay folder rather
    than trusted: it arrives from the page, and it ends up in a config file.
    """
    from . import demos
    from .cli import load_prefs, save_prefs

    folder = _replays(state)
    if folder is None:
        return {"ok": False, "error": "CS2's install was not found"}

    wanted = str(body.get("name") or "")
    known = {d["name"] for d in demos.installed(folder)}
    if wanted and wanted not in known:
        return {"ok": False, "error": f"there is no demo called {wanted!r}"}
    if wanted and not re.fullmatch(r"[A-Za-z0-9_.\-]+", wanted):
        # The name goes into a key bind, where a space or ; would cut the
        # command short or run a second one.
        return {"ok": False, "error": "Rename this demo file to letters, digits, - and _ only, then pick it again."}

    key = str(body.get("key") or "F9").strip() or "F9"
    # A bind put there by Watch is for that one launch; one asked for by the
    # button is meant to stay. The difference is remembered so the next launch
    # knows which of the two it is looking at.
    just_once = bool(body.get("once"))
    prefs = load_prefs()
    profiles.remember(prefs, _active_account(state),
                      {"demo_pick": wanted, "demo_key": key,
                       "demo_once": just_once and bool(wanted)})
    save_prefs(prefs)

    root = steam.cfg_dir(state.cs2_install)
    mine = root / state.cfg_folder
    session = backup.BackupSession(note="demo: bind")

    # Two files, on purpose, because they change at different times. The hook
    # in the autoexec is written once; the file it execs is rewritten every
    # time a demo is chosen. So a launch plays the current choice with nothing
    # pressed, and the same file can be re-run from the console to switch
    # demos without restarting.
    emit.write_text_file(mine / DEMO_NOW, demos.render_now(wanted), session)

    if not wanted:
        return {"ok": True, "cleared": True, "live": True}

    emit.write_text_file(
        mine / DEMO_CFG,
        demos.render_hook(f"{state.cfg_folder}/{DEMO_NOW}"), session)
    linked = emit.ensure_exec_line(
        mine / "autoexec.vcfg", f"{state.cfg_folder}/{DEMO_CFG}", session,
        title="Demo playback (cs2-autoconfig)", shout="DEMO")

    # Whether the key will work in the session that is up. A config only takes
    # effect in a game that read it at startup, so a bind written after the
    # game started is a correct file bound to nothing -- which looks exactly
    # like the feature being broken. Comparing the two timestamps is the only
    # way to tell, and it is worth the second it costs.
    from . import launcher

    live = steam.cs2_running_recent(4.0)
    # Whether this session will pick it up on its own. It will not: the hook
    # runs at startup, so a demo chosen afterwards needs the console line or
    # another launch.
    key_works = False
    if live:
        started = launcher.game_started_at()
        try:
            written = (mine / DEMO_NOW).stat().st_mtime
        except OSError:
            written = 0
        key_works = bool(started and written and started > written)

    return {"ok": True, "name": wanted, "key": key, "linked": linked,
            "running": live, "key_works": key_works,
            # What to type in the console when the key cannot work yet. The
            # same file, run by hand.
            "console": f"exec {state.cfg_folder}/{DEMO_NOW}",
            "command": demos.play_command(wanted)}


def _crosshairx(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Whether Crosshair X is installed, and whether it is up. Read-only."""
    from . import crosshairx, steam

    state.refresh()
    if state.steam_root is None:
        return {"ok": True, "installed": False, "running": False,
                "app_id": crosshairx.APP_ID, "name": crosshairx.APP_NAME}
    libs = steam.find_libraries(state.steam_root)
    return {"ok": True, **crosshairx.summary(libs)}


def _crosshairx_start(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Start Crosshair X, having been asked to."""
    from . import crosshairx, steam

    state.refresh()
    if state.steam_root is None:
        return {"ok": False, "error": "Steam was not found"}
    if not crosshairx.find(steam.find_libraries(state.steam_root)):
        return {"ok": False, "error": f"{crosshairx.APP_NAME} is not installed"}
    return crosshairx.start()


def _crosshairx_display(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Crosshair X's display mode and screen, and the screens there are."""
    from . import crosshairx

    return {"ok": True, **crosshairx.display_summary()}


def _crosshairx_display_set(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Change Crosshair X's display mode or screen (restarts it if it is up)."""
    from . import crosshairx

    mode = body.get("mode")
    screen = body.get("screen")
    if mode is None and screen is None:
        return {"ok": False, "error": "nothing to change"}
    done = crosshairx.apply_display(
        mode=str(mode) if mode is not None else None,
        screen=str(screen) if screen is not None else None)
    if done.get("ok"):
        done.update(crosshairx.display_summary())
    return done


def _companions(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Every companion this account has added, and whether each is running."""
    from . import companions, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {"ok": True, "companions": companions.survey(ui)}


def _inventory(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """This account's CS2 inventory, read straight from Steam. Read-only."""
    from . import inventory

    with state.lock:
        state.refresh()
        user = state.user_for(body.get("account"))
    result = {**inventory.fetch(user.steam_id64, force=bool(body.get("force"))),
              "steam_id": str(user.steam_id64)}
    if result.get("ok"):
        result["groups"] = inventory.grouped(result["items"])
    return result


def _companions_browse(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Open the native picker for a program, to add as a companion."""
    from . import picker

    chosen = picker.pick_exe()
    if not chosen:
        return {"ok": True, "cancelled": True, "path": None}
    return {"ok": True, "cancelled": False, "path": chosen}



def _inventory_market(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Open an item for the player to review and sell on Steam."""
    from . import steamweb

    asset = str(body.get("asset") or "")
    if not asset.isascii() or not asset.isdecimal() or len(asset) > 20:
        return {"ok": False, "error": "Choose a valid inventory item."}
    if not steamweb.available() or not steamweb.linked():
        return {"ok": False, "connect": True, "error": "Connect Steam in Settings to open this item."}
    state.refresh()
    user = state.user_for(body.get("account"))
    if str(user.steam_id64) != str(body.get("steam_id") or ""):
        return {"ok": False, "error": "That item is from a different Steam inventory."}
    steamweb.window(f"https://steamcommunity.com/profiles/{user.steam_id64}/inventory/#730_2_{asset}",
                    hidden=False, title="Steam Inventory")
    return {"ok": True}

def _inventory_inspect(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Open Steam's own "Inspect in Game" link for one item.

    The link itself comes from Steam -- see cs2cfg.inventory -- never built
    here. Checked before it is opened, the same reasoning as every other
    os.startfile in this file: a link pasted back from the page has to still
    look like what it claims to be, or this becomes a way to open anything
    at all through a field that was supposed to hold one specific kind of
    Steam URI.
    """
    link = str(body.get("link") or "")
    if not link.startswith("steam://rungame/730/") or "csgo_econ_action_preview" not in link:
        return {"ok": False, "error": "that does not look like an inspect link"}
    if sys.platform != "win32":
        return {"ok": False, "error": "this opens Steam, which needs Windows"}
    try:
        os.startfile(link)
    except OSError as exc:
        return {"ok": False, "error": f"could not ask Steam to open: {exc}"}
    return {"ok": True, "detail": "Opening in CS2…"}


def _skins_vpk(state: State) -> Path:
    state.refresh()
    if not state.cs2_install:
        raise steam.SteamError("CS2 is not installed where Steam says it should be")
    vpk = state.cs2_install / "game" / "csgo" / "pak01_dir.vpk"
    if not vpk.is_file():
        raise steam.SteamError("the game's own data file was not found")
    return vpk


def _skins_catalog(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Every weapon/finish combo CS2 has released -- names and rarity only,
    read fresh from the account's own install. See cs2cfg.skins_catalog."""
    from . import skins_catalog

    try:
        vpk_path = _skins_vpk(state)
        items = skins_catalog.build(vpk_path, force=bool(body.get("force")))
    except (steam.SteamError, skins_catalog.CatalogError) as exc:
        return {"ok": False, "error": str(exc)}

    # Items only: the page groups them itself. Sending a grouped copy as
    # well doubled the answer once stickers (thousands of them) came in.
    return {"ok": True, "items": items, "count": len(items)}


def _skins_music(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Every music kit with the song parts the player's game files hold
    (MVP song first). See cs2cfg.econ."""
    from . import econ, skins_catalog

    try:
        vpk_path = _skins_vpk(state)
        items = skins_catalog.build(vpk_path, force=bool(body.get("force")))
    except (steam.SteamError, skins_catalog.CatalogError) as exc:
        return {"ok": False, "error": str(exc)}
    kits = []
    for it in items:
        if it["kind"] != "music":
            continue
        kits.append({"kit": it["paintkit"], "name": it["skin_name"],
                     "artist": it.get("artist", ""), "art": it["art"],
                     "parts": econ.song_parts(vpk_path, it["paintkit"])})
    return {"ok": True, "kits": kits}


def _skins_tool_status(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Whether a 3D viewer tool is configured, and whether it is actually
    sitting where it was last pointed at. Never fetched or run by this
    application on its own -- see cs2cfg.skin_render."""
    from . import skin_render
    from .cli import load_prefs

    return {"ok": True, **skin_render.status(load_prefs())}


def _skins_tool_browse(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Open the native picker so the user can point at their own copy of
    the viewer tool, wherever they installed it."""
    from . import picker

    chosen = picker.pick_exe(title="Choose Source2Viewer-CLI.exe")
    if not chosen:
        return {"ok": True, "cancelled": True, "path": None}
    return {"ok": True, "cancelled": False, "path": chosen}


def _skins_tool_set(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Remember where the user says the viewer tool lives."""
    from . import skin_render
    from .cli import load_prefs, save_prefs

    path = str(body.get("path") or "").strip()
    prefs = load_prefs()
    prefs[skin_render.PREF_KEY] = path
    save_prefs(prefs)
    return {"ok": True, **skin_render.status(prefs)}


def _companions_act(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Add, remove, or flip whether one starts with the game."""
    from . import companions, profiles
    from .cli import load_prefs, save_prefs

    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)

    what = str(body.get("do") or "").strip()
    try:
        if what == "add":
            changes = companions.add(
                ui, str(body.get("exe") or ""), str(body.get("name") or ""),
                str(body.get("args") or ""), bool(body.get("with_game", True)))
        elif what == "remove":
            changes = companions.remove_one(ui, str(body.get("id") or ""))
        elif what == "with_game":
            changes = companions.set_with_game(
                ui, str(body.get("id") or ""), bool(body.get("value")))
        else:
            return {"ok": False, "error": f"no such action: {what or '(none)'}"}
    except companions.CompanionError as exc:
        return {"ok": False, "error": str(exc)}

    profiles.remember(prefs, account, changes)
    save_prefs(prefs)
    fresh = profiles.ui_for(prefs, account)
    return {"ok": True, "companions": companions.survey(fresh)}


def _apps(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import apps, profiles
    from .cli import load_prefs
    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {"ok": True, "apps": apps.survey(ui),
            "teamspeak": ui.get("teamspeak_server", {})}


def _apps_set(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import apps, profiles
    from .cli import load_prefs, save_prefs
    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)
    try:
        if "server" in body:
            changes = {"teamspeak_server": apps.server(body["server"])}
        else:
            changes = apps.configure(ui, str(body.get("app") or ""), body)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    profiles.remember(prefs, account, changes)
    save_prefs(prefs)
    return _apps(state, {})


def _apps_launch(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import apps, profiles
    from .cli import load_prefs
    ui = profiles.ui_for(load_prefs(), _active_account(state))
    kind = str(body.get("app") or "")
    if kind == "gamebar":
        return apps.open_url("ms-gamebar:")
    if kind == "teamspeak-join":
        try:
            return apps.open_url(apps.join_url(ui.get("teamspeak_server", {})))
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
    return apps.launch(ui, kind)


def _faceit_apps(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The FACEIT client and FACEIT AC: installed, running, start with game."""
    from . import faceit_apps, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {"ok": True, "apps": faceit_apps.survey(ui)}


def _faceit_apps_set(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Turn 'start with the game' on or off for one of them."""
    from . import companions, faceit_apps, profiles
    from .cli import load_prefs, save_prefs

    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)
    try:
        changes = faceit_apps.set_with_game(
            ui, str(body.get("app") or ""), bool(body.get("with_game")),
            str(body.get("exe") or ""))
    except companions.CompanionError as exc:
        return {"ok": False, "error": str(exc)}
    profiles.remember(prefs, account, changes)
    save_prefs(prefs)
    return {"ok": True, "apps": faceit_apps.survey(profiles.ui_for(prefs, account))}


def _faceit_apps_launch(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Start the FACEIT client or FACEIT AC now."""
    from . import faceit_apps, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return faceit_apps.launch(ui, str(body.get("app") or ""))


def _match_state(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The match waiting to be accepted, if any, and whether alerts are on."""
    from . import matchwatch

    return {"ok": True, "alert": matchwatch.current(),
            "enabled": matchwatch.enabled()}


def _match_accept(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The alert's Accept: CS2 is clicked, FACEIT is only brought forward."""
    from . import matchwatch

    return matchwatch.accept()


def _match_dismiss(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    from . import matchwatch

    matchwatch.dismiss()
    return {"ok": True}


def _match_settings(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Turn the match-found alert on or off. App-wide, not per account."""
    from . import matchwatch
    from .cli import load_prefs, save_prefs

    prefs = load_prefs()
    if "enabled" in body:
        prefs["match_alert"] = bool(body.get("enabled"))
        matchwatch.set_enabled(prefs["match_alert"])
    for key in ("sound", "on_top"):
        if key in body:
            prefs["match_alert_" + key] = bool(body[key])
    if any(key in body for key in ("enabled", "sound", "on_top")):
        save_prefs(prefs)
    return {"ok": True, "enabled": bool(prefs.get("match_alert", True)),
            "sound": bool(prefs.get("match_alert_sound", True)),
            "on_top": bool(prefs.get("match_alert_on_top", True))}


def _companions_start(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Start one companion, by the id its tile was drawn with."""
    from . import companions, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    wanted = str(body.get("id") or "")
    found = next((c for c in companions.listed(ui) if c["id"] == wanted), None)
    if found is None:
        return {"ok": False, "error": "that companion was not found"}
    return companions.start(found)


def _win_graphics(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """What Windows currently has for CS2. Reads only."""
    from . import wingraphics

    state.refresh()
    many = len(getattr(state.machine, "gpus", []) or []) > 1 if state.machine else False
    out = {"ok": True, **wingraphics.describe(state.cs2_install, multi_gpu=many)}

    # The two parts the choice on this card is actually about. Named and
    # scored, because "lean on the graphics card" means something different
    # when you can see which card it is and how it compares.
    machine = state.machine
    if machine is not None:
        kb = state.kb
        try:
            from .profile import estimate_fps

            cpu = kb.match_cpu(machine.cpu.name) if machine.cpu else None
            gpu = kb.match_gpu(machine.gpu.name) if machine.gpu else None
            pixels = 1920 * 1080
            _, cpu_ceiling, gpu_ceiling, _ = estimate_fps(
                cpu.index if cpu else 0, gpu.index if gpu else 0, pixels, "balanced")
        except Exception:
            cpu = gpu = None
            cpu_ceiling = gpu_ceiling = 0
        out["parts"] = {
            "cpu": {
                "name": machine.cpu.name if machine.cpu else "",
                "score": round(cpu.index) if cpu else None,
                "ceiling": int(cpu_ceiling),
                "detail": (f"{machine.cpu.cores} cores / {machine.cpu.threads} threads"
                           if machine.cpu and machine.cpu.cores else ""),
            },
            "gpu": {
                "name": machine.gpu.name if machine.gpu else "",
                "score": round(gpu.index) if gpu else None,
                "ceiling": int(gpu_ceiling),
                "detail": (f"{machine.gpu.vram_gb:g} GB VRAM"
                           if machine.gpu and machine.gpu.vram_gb else ""),
            },
        }
    return out


def _win_graphics_apply(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Set them, or put them back. Only ever because somebody pressed it."""
    from . import wingraphics

    state.refresh()
    if body.get("clear"):
        return wingraphics.clear(state.cs2_install)
    return wingraphics.apply(state.cs2_install)


def _pc_state(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The PC settings the app has changed, and whether each is on right now."""
    from . import pcstate

    return pcstate.status()


def _pc_state_restore(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Give the PC its own settings back now, without quitting. Never prompts."""
    from . import pcstate

    result = pcstate.put_back_now()
    result["ok"] = True
    return result


def _settle_win_graphics(state: State, wanted: bool) -> Dict[str, Any]:
    """Keep Windows in step with the switch, on the way into a launch.

    Only when the switch is on, and only when something would actually
    change: a launch that rewrites a registry value to the value it already
    holds is a launch that touched the registry for nothing.
    """
    from . import wingraphics

    if not wanted:
        return {}
    try:
        state.refresh()
        now = wingraphics.describe(state.cs2_install)
        if not now.get("supported") or now.get("done"):
            return {}
        return wingraphics.apply(state.cs2_install)
    except Exception as exc:          # never stop a launch over this
        return {"ok": False, "error": str(exc)}



# --- first-run setup and automatic sync -------------------------------------

def _configs_prepare(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Local startup work. Never invokes the helper or edits Steam preferences."""
    from . import configbundle, firstrun
    from .cli import load_prefs

    state.refresh()
    account = _active_account(state)
    ui = profiles.ui_for(load_prefs(), account)
    user = next((u for u in state.users if u.account_id == account), None)
    target = ui.get("target_fps")
    profile = build_profile(state.machine, state.kb,
                            intent=ui.get("intent") or "balanced",
                            target_fps=_frame_goal(state.machine, target),
                            current_video=steam.read_video_cfg(user) if user else {},
                            hide_crosshair=bool(ui.get("hide_crosshair")),
                            load_bias=str(ui.get("load_bias") or "auto"))
    launch = plan_launch_options("", state.machine, state.kb,
                                exec_path=f"{state.cfg_folder}\\autoexec.vcfg")
    result = configbundle.prepare(account, state.cfg_folder, state.cfg_name,
                                 emit.render_cfg(profile, state.kb, state.cfg_name),
                                 emit.render_launch_notes(profile, launch.line, launch.removed, launch.added))
    result.update(ok=True, state="ready", installed=False, reason="Ready in the app. Allow config files to send them to CS2.")
    if not state.cs2_install:
        result.update(state="no_game", reason="Ready in the app. CS2 is not installed on this PC.")
    if ui.get(firstrun.CFG_WRITE_KEY) is True:
        if steam.cs2_running():
            result.update(state="waiting", reason="Ready in the app. Close CS2, then refresh to send them.")
        elif not state.cs2_install:
            result.update(state="no_game", reason="Ready in the app. CS2 is not installed on this PC.")
        else:
            try:
                written = configbundle.install(Path(result["root"]), steam.cfg_dir(state.cs2_install), state.cfg_folder)
                result.update(installed=True, state="installed", installation=written,
                              reason="Ready in CS2. Existing files were backed up before changes.")
                if written.get("preserved"):
                    result["reason"] += " Your edits to the imported file were kept."
            except (OSError, ValueError) as exc:
                result.update(state="waiting", reason=str(exc))
    result["folder"] = str(steam.cfg_dir(state.cs2_install) / state.cfg_folder) if result["installed"] else result["root"]
    return result


def _configs_import_pick(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cfgscan, configbundle, picker
    account = _active_account(state)
    folder = body.get("kind") == "folder"
    paths = [picker.pick_folder(title="Bring your own configs")] if folder else picker.pick_files()
    if not paths or not paths[0]:
        return {"ok": True, "cancelled": True}
    texts = configbundle.snapshot(paths, folder=folder)
    if account != _active_account(state):
        raise ValueError("The Steam account changed. Choose your files again.")
    scope = Path(paths[0]) if folder else Path(os.path.commonpath([str(Path(p).parent) for p in paths]))
    root = cfgscan.find_cfg_root(scope)
    app_root = configbundle.storage(account, state.cfg_folder).resolve()
    if any(app_root == (root / r).resolve() or app_root in (root / r).resolve().parents for r in texts):
        raise ValueError("These are already the app's prepared files. Choose your original config folder.")
    token = secrets.token_urlsafe(24)
    state.config_import = {"token": token, "account": account, "texts": texts,
                           "sources": [str((root / r).resolve()).casefold() for r in texts]}
    return {"ok": True, "token": token, "files": list(texts), "selected": [] if folder else list(texts)}


def _configs_import_preview(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import configbundle
    held = state.config_import
    if not held or body.get("token") != held["token"] or held["account"] != _active_account(state):
        raise ValueError("Choose your files again; this import has expired.")
    entries = body.get("entries")
    if not isinstance(entries, list):
        raise ValueError("Choose the files to load.")
    result = configbundle.rebuild(held["texts"], entries, state.cfg_folder)
    held["result"] = result
    held["preview"] = secrets.token_urlsafe(24)
    return {"ok": True, "token": held["preview"], **{k: v for k, v in result.items() if k not in ("text", "profile_files")}}

def _game_cfg_root(state: State) -> Optional[Path]:
    state.refresh()
    return steam.cfg_dir(state.cs2_install) if state.cs2_install else None


def _sync_round(state: State, force: bool = False) -> Dict[str, Any]:
    """One automatic sync round for the account this window is showing."""
    from . import autosync, cloud
    from .cli import load_prefs, save_prefs

    # Checked before anything touches Steam or the hardware: a PC that is not
    # signed in pays nothing for this running in the background.
    if not cloud.signed_in():
        return {"ok": False, "action": "none", "at": time.time(),
                "reason": "sign in with Steam to sync"}
    result = autosync.run(_active_account(state), _game_cfg_root(state),
                          state.cfg_folder, load_prefs=load_prefs,
                          save_prefs=save_prefs, force=force)
    if result.get("action") == "pull" and result.get("ok"):
        result["applied"] = _after_pull(state, result)
    return result


def _after_pull(state: State, result: Dict[str, Any]) -> Dict[str, Any]:
    """Put settings that came from another PC to work here, straight away.

    Overlay and lighting take their new settings live. When the cloud brought
    the player's picture/config choices, the normal apply runs for this PC's
    own hardware with them -- the same thing the Apply button does, backups
    included -- so a new PC is ready without anybody pressing anything.
    """
    from . import autosync, profiles
    from .cli import load_prefs

    done: Dict[str, Any] = {}
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, _active_account(state))
    changed = set(result.get("prefs") or [])
    try:
        if any(k.startswith("overlay_") for k in changed):
            from .overlay.settings import read as overlay_read
            state.overlay.configure(overlay_read(ui))
            done["overlay"] = True
        if any(k.startswith("rgb_") for k in changed):
            from .rgb import read_settings as rgb_read
            state.rgb.configure(rgb_read(ui))
            done["lighting"] = True
        if any(k.startswith("mouse_") for k in changed):
            from .mouse import read_settings as mouse_read
            state.mouse.apply_later(mouse_read(ui))
            done["mouse"] = True
    except Exception:
        pass
    if (changed & set(autosync.APPLY_PREFS) or result.get("written")) \
            and ui.get(autosync.CFG_WRITE_KEY):
        body = {k: ui[k] for k in autosync.APPLY_PREFS if k in ui}
        body["account"] = _active_account(state)
        try:
            applied = _apply(state, body)
            done["apply"] = bool(applied.get("ok"))
        except Exception:
            done["apply"] = False
    return done


def _sync_loop(state: State):
    from . import autosync

    loop = getattr(state, "sync", None)
    if loop is None:
        loop = autosync.Loop(lambda force=False: _sync_round(state, force))
        state.sync = loop
    return loop


def _sync_status(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """What the last automatic round did, and whether rounds are running."""
    from . import autosync, profiles
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {"ok": True, "auto": ui.get(autosync.AUTO_KEY) is not False,
            "last": _sync_loop(state).last}


def _sync_now(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    return {"ok": True, "last": _sync_loop(state).once(force=True)}


def _sync_auto(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    from . import autosync
    from .cli import load_prefs, save_prefs

    prefs = load_prefs()
    prefs.setdefault("ui", {})[autosync.AUTO_KEY] = bool(body.get("on", True))
    save_prefs(prefs)
    if body.get("on", True):
        _sync_loop(state).nudge()
    return {"ok": True, "auto": bool(body.get("on", True))}


def _setup_regions(state: Optional[State] = None) -> List[Dict[str, Any]]:
    """Regions for the wizard's optional lock step, once the lock exists.

    Empty -- which keeps the step hidden -- whenever the region lock is not
    in this build or the helper it needs is not installed yet.
    """
    from . import elevated

    try:
        from . import serverlock  # type: ignore[attr-defined]
    except ImportError:
        return []
    if not elevated.ready():
        return []
    if state is not None:
        # A first run has no Valve directory cached yet: start the same ping
        # sweep the Play tab uses, so the list fills in and the lock can apply.
        try:
            _servers_ping_start(state, {})
            _server_lock_service(state)
        except Exception:
            pass
    try:
        regions = serverlock.list_regions()
    except Exception:
        regions = []
    if not regions:
        from . import serverping
        regions = [r | {"ping_ms": None} for r in serverping.parse_regions(serverping.FALLBACK)]
    out = []
    for r in regions or []:
        code = str((r or {}).get("code") or "")
        if not code or r.get("partner"):
            continue  # partner relays carry routes, not CS2 game servers
        ping = r.get("ping_ms")
        place = ", ".join(x for x in (str(r.get("city") or ""), str(r.get("country") or "")) if x)
        out.append({"id": code, "label": place or code.upper(),
                    "blurb": (f"About {round(ping)} ms from here. " if ping is not None else "")
                             + "Play here. Block every other region for CS2.",
                    "ping_ms": ping})
    out.sort(key=lambda x: (x["ping_ms"] is None, x["ping_ms"] or 0))
    return out


def _setup_region_lock(code: Any, state: Optional[State] = None) -> Dict[str, Any]:
    """Apply the wizard's region choice through the region lock, if present."""
    try:
        from . import serverlock  # type: ignore[attr-defined]
    except ImportError:
        return {}
    try:
        if code:
            # The lock needs Valve's full directory; on a first run the sweep
            # started by the wizard may still be fetching it. Wait briefly.
            survey = getattr(state, "server_ping", None) if state is not None else None
            deadline = time.monotonic() + 20
            while survey is not None and survey.directory_snapshot() is None and time.monotonic() < deadline:
                time.sleep(0.5)
            serverlock.request_lock(str(code))
        return {"ok": True, "region": code or None}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def _this_pc(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """This PC and its screens; the new-PC line is handed out once."""
    from . import thispc

    found = thispc.last() or thispc.check()
    out = thispc.summary(found)
    if body.get("seen"):
        found["state"] = "same"
        thispc._last = found
    return {"ok": True, **out}


def _this_pc_screen(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """The player's pick of the screen CS2 opens on, for this PC only."""
    from . import thispc

    thispc.set_game_screen(str(body.get("device") or ""))
    return {"ok": True, **thispc.summary(thispc.last() or thispc.check())}


def _setup_screens() -> List[Dict[str, Any]]:
    """This PC's screens for the setup guide's screen step."""
    try:
        from . import thispc

        return thispc.summary(thispc.last() or thispc.check())["screens"]
    except Exception:
        return []


def _firstrun(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Everything the setup wizard shows, in one call. Reads only."""
    from . import audio, cloud, elevated, firstrun, profiles
    from .cli import load_prefs

    state.refresh()
    prefs = load_prefs()
    account = _active_account(state)
    ui = profiles.ui_for(prefs, account)
    libraries = steam.find_libraries(state.steam_root) if state.steam_root else []

    try:
        sound = audio.summary()
    except Exception as exc:          # no audio stack is not a reason to fail
        sound = {"error": str(exc)}

    return {
        "ok": True,
        "needed": firstrun.needed(prefs),
        "steps": list(firstrun.STEPS),
        "account": account,
        "cloud": cloud.status(),
        "sync": _sync_loop(state).last,
        "cfg": firstrun.cfg_access(_game_cfg_root(state), probe=False),
        "helper": elevated.status(),
        "sound": sound,
        "presets": firstrun.presets(state.machine, state.kb),
        "apps": firstrun.known_apps(libraries, ui),
        "themes": list(firstrun.THEMES),
        "regions": _setup_regions(state),
        "screens": _setup_screens(),
        "current": {k: ui.get(k) for k in ("intent", "theme", "audio_output",
                                           "audio_input", "cfg_write_ok", "sync_auto")},
    }


def _helper_status(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Whether the one-time administrator helper is in place."""
    from . import elevated

    return {"ok": True, **elevated.status()}


def _helper_install(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """The one administrator prompt: put the helper in place.

    Also makes this PC's CS2 cfg folder writable and joins Performance Log
    Users, so nothing later has to ask again. See cs2cfg/elevated.py.
    """
    from . import elevated, temps

    result = elevated.install(_game_cfg_root(state))
    if result.get("ok"):
        try:
            temps.start_helper()      # sensors behind administrator, no prompt now
        except Exception:
            pass
    return {**result, **elevated.status()}


def _firstrun_finish(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Save the wizard's answers, put the sound devices in place, then sync."""
    from . import firstrun, profiles
    from .cli import load_prefs, save_prefs

    state.refresh()
    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)
    libraries = steam.find_libraries(state.steam_root) if state.steam_root else []
    answers = body.get("answers") if isinstance(body.get("answers"), dict) else body

    # The screen CS2 opens on: this PC only, never synced (cs2cfg/thispc.py).
    if "game_screen" in answers:
        from . import thispc

        try:
            thispc.set_game_screen(str(answers.get("game_screen") or ""))
        except ValueError:
            pass        # unplugged since the step was shown; keep the old pick

    imported = answers.get("import")
    held = state.config_import
    if imported:
        from . import configbundle, layouts
        if not held or imported != held.get("preview") or held["account"] != account:
            raise ValueError("Choose your files again; this import has expired.")
        app_root = configbundle.storage(account, state.cfg_folder)
        source_file = app_root / "_import_sources.json"
        sources = json.loads(source_file.read_text(encoding="utf-8")) if source_file.exists() else []
        configbundle.write_changed(app_root, {
            configbundle.IMPORTED: held["result"]["text"],
            **held["result"]["profile_files"],
            "_import_sources.json": json.dumps(sorted(set(sources) | set(held["sources"]))),
        }, "accept wizard import")
        # The rebuilt stream is the new standard layout, not a previously
        # selected match profile. Keep pins/registry but clear that UI pointer.
        pointer = layouts._current_path(app_root)
        if layouts.load_current(app_root) is not None:
            backup.BackupSession("import: standard layout pointer").add(pointer)
            layouts.save_current(app_root, None)

    # Permission given but the helper not put in place yet (the page normally
    # does that on the permission step itself): this is the one prompt.
    helper: Dict[str, Any] = {}
    if answers.get("cfg_write"):
        from . import elevated

        if not elevated.ready() and sys.platform == "win32":
            helper = elevated.install(_game_cfg_root(state))

    changes = firstrun.answers_to_changes(answers, ui,
                                          firstrun.known_apps(libraries, ui))
    if imported:
        changes["cfg_folder"] = str(configbundle.storage(account, state.cfg_folder))
    profiles.remember(prefs, account, changes)
    save_prefs(prefs)

    sound = answers.get("sound")
    if isinstance(sound, dict) and (sound.get("output") or sound.get("input")):
        try:
            _audio_pin(state, {"output": sound.get("output") or "",
                               "input": sound.get("input") or "", "enforce": True})
        except Exception:
            pass                       # saved anyway; the keeper retries

    region = _setup_region_lock(answers.get("region_lock"), state) if answers.get("region_lock") else {}

    # Permission may just have been given: files waiting on it can land now.
    _sync_loop(state).nudge()
    return {"ok": True, "saved": sorted(changes), "helper": helper, "region": region,
            "ui": profiles.ui_for(load_prefs(), account)}


# --- the cloud account ------------------------------------------------------

def _cloud(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Who is signed in, on what plan, and what is still missing.

    Never raises: the page asks for this while drawing, so a cloud that is
    down has to read as signed out rather than taking the panel with it.
    """
    from . import cloud

    return {"ok": True, **cloud.status()}


def _cloud_login(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Begin a browser sign-in, and open the browser on it.

    The state and the verifier are kept here rather than handed to the page.
    The page has no use for them -- it only needs to know whether the browser
    half has finished -- and the verifier is the one thing in this exchange
    that must not travel further than it has to.
    """
    from . import cloud

    provider = str(body.get("provider") or "steam")
    link = bool(body.get("link"))
    try:
        started = cloud.begin_login(provider, link=link)
    except cloud.CloudError as exc:
        return {"ok": False, "error": str(exc)}

    state._login = started
    # In the app window, Steam's OpenID page opens in the app's own Steam
    # window, so this one sign-in also covers match history and anything else
    # that reads Steam's site. A browser tab falls back to the browser.
    from . import steamweb

    if provider == "steam" and steamweb.available():
        _steam_hooks(state)
        if steamweb.sign_in(started["url"]):
            return {"ok": True, "opened": True, "provider": provider, "link": link}
    if not _open_in_default_browser(started["url"]):
        return {"ok": True, "opened": False, "url": started["url"],
                "detail": "Open this in your browser to finish signing in"}
    return {"ok": True, "opened": True, "provider": provider, "link": link}


def _cloud_poll(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Has the browser half finished? Asked repeatedly by the page."""
    from . import cloud

    pending = getattr(state, "_login", None)
    if not pending:
        return {"ok": True, "waiting": False, "nothing": True}
    try:
        answer = cloud.claim_login(pending["state"], pending["verifier"])
    except cloud.CloudError as exc:
        state._login = None
        return {"ok": False, "error": str(exc)}
    if not answer.get("waiting"):
        state._login = None
        cloud.forget_me()
    return {"ok": True, **answer}


def _cloud_cancel(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    state._login = None
    return {"ok": True}


def _cloud_password(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Sign in, open an account, or attach an address to one."""
    from . import cloud

    email = str(body.get("email") or "").strip()
    password = str(body.get("password") or "")
    mode = str(body.get("mode") or "login")
    try:
        if mode == "register":
            answer = cloud.register(email, password)
        elif mode == "link":
            answer = cloud.add_password(email, password)
        else:
            answer = cloud.sign_in(email, password)
    except cloud.CloudError as exc:
        return {"ok": False, "error": str(exc)}
    cloud.forget_me()
    return {"ok": True, **answer}


def _cloud_logout(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    from . import cloud

    from . import steamweb

    state._login = None
    state._steam_login = None
    # Signing out here is a choice: do not sign the cloud back in quietly.
    steamweb.mark({"cloud_off": True})
    return cloud.sign_out()


def _lineups_pictures(state, body):
    from .overlay.tools.lineups import creating
    if body.get('action') == 'stop':
        legacy = state.overlay.picture_session
        if legacy and legacy.active:
            legacy.abort()
            state.overlay._configure_gsi(state.overlay._settings['overlay_enabled'])
        if hasattr(state.overlay, 'cancel_creating'):
            return creating(state, {'action': 'cancel'})
        return {'available': True, 'active': False, 'text': legacy.text if legacy else 'Pictures stopped.'}
    if body.get('action') == 'status':
        return creating(state, {'action': 'status'})
    if not state.overlay._settings['overlay_enabled'] or 'lineups' not in state.overlay._settings['overlay_tools']:
        return {'available': False, 'active': False, 'text': 'Turn on the overlay and Lineups first.'}
    return {'available': True, 'active': False,
            'text': 'Open Lineups, choose a lineup, then press Make lineup pictures.'}


def _lineups_art(state, key):
    from .lineups.radar import picture
    from .paths import user_data_dir
    if not state.overlay._settings['overlay_enabled'] or 'lineups' not in state.overlay._settings['overlay_tools']:
        return None
    try:
        package = _skins_vpk(state)
    except (OSError, ValueError, AttributeError, steam.SteamError):
        return None
    return picture(package, user_data_dir(), key) if package else None


def _overlay_pinned_context(state):
    """Read saved profile names without rescanning configs or invoking web APIs."""
    from . import profiles, setups, layouts
    from .cli import load_prefs
    prefs = load_prefs()
    account = prefs.get('ui', {}).get('pinned_account')
    if not account and state.steam_root:
        from . import whoami
        account, _ = whoami.current(state.steam_root, [u.account_id for u in state.users])
    ui = profiles.ui_for(prefs, account)
    current = layouts.load_current(state.cfg_scan.root) if state.cfg_scan else None
    return {'theme': ui.get('theme', 'violet'),
            'profiles': {'setup': setups.listing(ui).get('live'), 'layout': current}}


def _setups(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Every named setup this account has, and which one it is following."""
    from . import profiles, setups
    from .cli import load_prefs

    ui = profiles.ui_for(load_prefs(), _active_account(state))
    return {"ok": True, **setups.listing(ui)}


def _setups_act(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Save, switch to, rename or delete one.

    Switching only writes preferences -- it decides what the next Apply will
    write, and changes nothing in the game or on disk by itself. That is why
    it needs no confirmation and no backup.
    """
    from . import profiles, setups
    from .cli import load_prefs, save_prefs

    account = _active_account(state)
    prefs = load_prefs()
    ui = profiles.ui_for(prefs, account)

    what = str(body.get("do") or "").strip()
    name = str(body.get("name") or "")
    try:
        if what == "save":
            changes = setups.save(ui, name)
        elif what == "use":
            changes = setups.use(ui, name)
        elif what == "rename":
            changes = setups.rename(ui, name, str(body.get("to") or ""))
        elif what == "delete":
            changes = setups.remove(ui, name)
        else:
            return {"ok": False, "error": f"no such action: {what or '(none)'}"}
    except setups.SetupError as exc:
        return {"ok": False, "error": str(exc)}

    if what in ("rename", "delete"):
        from . import goxlr
        changes.update(goxlr.update_binding(ui, account, setups.clean_name(name),
                       rename=setups.clean_name(str(body.get("to") or "")) if what == "rename" else ""))
    profiles.remember(prefs, account, changes)
    save_prefs(prefs)
    fresh = profiles.ui_for(prefs, account)
    return {"ok": True, "ui": fresh, **setups.listing(fresh)}


def _setup_export(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Write this account's setup to a file the user chooses."""
    from . import picker, portable, profiles
    from .cli import load_prefs

    account = _active_account(state)
    ui = profiles.ui_for(load_prefs(), account)

    where = str(body.get("path") or "").strip()
    if not where:
        suggested = f"cs2-setup{portable.SUFFIX}"
        where = picker.save_file(suggested, "Save this setup") or ""
    if not where:
        return {"ok": False, "declined": True, "error": "no file chosen"}

    folder = ui.get("cfg_folder") or ""
    try:
        out = portable.write(Path(where), ui,
                             Path(folder) if folder else None,
                             str(body.get("note") or ""))
    except OSError as exc:
        return {"ok": False, "error": f"could not write it: {exc}"}
    return {"ok": True, **out}


def _setup_inspect(_state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Say what a setup file holds. Reads only; writes nothing."""
    from . import picker, portable

    where = str(body.get("path") or "").strip()
    if not where:
        where = picker.pick_file("", "Choose a saved setup") or ""
    if not where:
        return {"ok": False, "declined": True, "error": "no file chosen"}
    try:
        return {"ok": True, **portable.read(Path(where))}
    except portable.SetupError as exc:
        return {"ok": False, "error": str(exc)}


def _setup_import(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Take a setup on, having been told which parts.

    Split deliberately from inspecting it: the page shows what is in the file
    and the user says yes to that, rather than to a filename. The config files
    go in behind a backup, like every other write here.
    """
    from . import backup, portable, profiles
    from .cli import load_prefs, save_prefs

    where = str(body.get("path") or "").strip()
    if not where:
        return {"ok": False, "error": "no file given"}
    try:
        found = portable.read(Path(where))
    except portable.SetupError as exc:
        return {"ok": False, "error": str(exc)}

    account = _active_account(state)
    prefs = load_prefs()
    took = []

    if body.get("settings", True) and found["prefs"]:
        profiles.remember(prefs, account, found["prefs"])
        save_prefs(prefs)
        took.append(f"{len(found['prefs'])} setting(s)")

    written = []
    stamp = ""
    if body.get("files") and found["files"]:
        folder = str(body.get("folder") or
                     profiles.ui_for(prefs, account).get("cfg_folder") or "")
        if not folder:
            return {"ok": False, "error": "no configuration folder to put them in"}
        target = Path(folder)
        session = backup.BackupSession("import a saved setup")
        for rel in found["files"]:
            existing = target / rel
            if existing.is_file():
                session.add(existing)
        # A set with nothing in it was never started, so there is nothing to
        # name and nothing to roll back to.
        stamp = "" if session.empty else session.stamp
        try:
            out = portable.unpack(Path(where), target)
        except OSError as exc:
            return {"ok": False, "error": f"could not unpack: {exc}"}
        written = out["written"]
        took.append(f"{len(written)} file(s)")
        state.cfg_scan = None

    return {"ok": True, "took": took, "written": written, "backup": stamp,
            "settings": found["prefs"] if body.get("settings", True) else {}}


def _update_status(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Where the update stands. Polled by the page; does not itself hit GitHub."""
    return {"ok": True, **_updater(state).summary()}


def _update_check(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Ask GitHub now rather than waiting for the timer."""
    checker = _updater(state)
    checker.check_once()
    return {"ok": True, **checker.summary()}


def _update_download(state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """Start fetching the update in the background.

    Returns immediately: the download runs on the checker's own thread and the
    page follows it through the status endpoint.
    """
    from . import updates

    checker = _updater(state)
    if checker.summary()["state"] == updates.DOWNLOADING:
        return {"ok": True, **checker.summary()}
    # Started here and nowhere else. Asking the timer as well used to start a
    # second one, and two downloads share one part-file and fight over it.
    # download_once() drops an overlapping call, so this is belt and braces.
    threading.Thread(target=checker.download_once, daemon=True,
                     name="cs2cfg-update-download").start()
    return {"ok": True, **checker.summary()}


def _update_install(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Put the downloaded version in place and restart.

    Only ever reached because someone pressed the button. The swap itself is
    handed to a script that waits for this process to exit, so the reply goes
    out first and the application closes a moment later.
    """
    from . import updates

    checker = _updater(state)
    summary = checker.summary()
    if summary["state"] != updates.READY:
        return {"ok": False, "error": "there is nothing downloaded to install"}

    # The release as it was found, attachment and all. Rebuilding one from
    # the summary loses the attachment, and the attachment is what decides
    # whether this copy is installed by running an installer or by copying
    # files over itself.
    release = checker.latest()
    if release is None:
        return {"ok": False, "error": "nothing is known to install"}
    try:
        script = updates.install(release, relaunch=bool(body.get("relaunch", True)))
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    # The new version opens a moment later and would set every PC setting
    # again, so the put-back is skipped for an update (cs2cfg/pcstate.py).
    from . import pcstate

    pcstate.mark_updating()
    return {"ok": True, "installing": True, "script": str(script),
            "version": release.version}


def _quit(_state: State, _body: Dict[str, Any]) -> Dict[str, Any]:
    """End the process, a moment after this reply has gone out.

    Used by the updater: the swap script cannot replace an executable that is
    still running, so it waits for this pid to vanish. The delay is only long
    enough for the response to reach the page.
    """
    import os

    def bye() -> None:
        try:
            _state.overlay.stop()
            _state.rgb.stop()       # hand the lights back before the process goes
        finally:
            os._exit(0)

    threading.Timer(0.6, bye).start()
    return {"ok": True, "closing": True}


def _update_settings(state: State, body: Dict[str, Any]) -> Dict[str, Any]:
    """Change how the updater behaves, and remember it.

    "auto_download" only ever governs fetching. Installing stays a decision the
    user makes each time, so there is deliberately no setting for it.
    """
    from .cli import load_prefs, save_prefs

    checker = _updater(state)
    prefs = load_prefs()
    prefs.setdefault("ui", {})

    if "auto_download" in body:
        wanted = bool(body["auto_download"])
        checker.set_auto_download(wanted)
        prefs["ui"]["update_auto_download"] = wanted
    if "auto_check" in body:
        wanted = bool(body["auto_check"])
        checker.set_auto_check(wanted)
        prefs["ui"]["update_auto_check"] = wanted
    if body.get("skip"):
        version = str(body["skip"])
        checker.skip_version(version)
        prefs["ui"]["update_skip"] = version
    if body.get("unskip"):
        checker.skip_version("")
        prefs["ui"]["update_skip"] = ""

    save_prefs(prefs)
    return {"ok": True, **checker.summary()}


def _refresh_apply_now(state: State) -> None:
    """Bring the in-game apply file up to date after a config change.

    Never allowed to fail the change itself: the change is already on disk,
    and the next successful refresh catches the file up anyway.
    """
    from . import applynow

    try:
        _sync_active_layout(state)
    except Exception:
        pass
    try:
        _apply_now_auto(state)
    except Exception:
        pass
    try:
        applynow.refresh(_rescan(state))
    except Exception:
        pass


def _apply_now_auto(state: State) -> Optional[str]:
    """Set up the apply key for a player who has none: F12, or the next free
    F key. Once per collection, so a player's own later choice stands."""
    from . import applynow, cfgscan

    result = _rescan(state)
    planned = applynow.ensure_auto_key(result)
    if planned is None:
        return None
    path, text, key = planned
    session = backup.BackupSession(note="apply-changes key, set up automatically")
    session.add(path)
    cfglang.write_config_text(path, text, "utf-8")
    backup.prune()
    state.cfg_scan = cfgscan.scan(result.root, result.cfg_root)
    return key


def _apply_now_follow_game(state: State, running: bool) -> None:
    """When CS2 starts or stops, rewrite the in-game apply file.

    Started: from now on the key sends only what changes after this point.
    Stopped: back to the full setup, remembered as what the next launch
    loads. Runs off the status poll's thread so the poll never waits.
    """
    previous = getattr(state, "_apply_game_up", None)
    state._apply_game_up = running
    if previous is None or previous == running:
        return

    def work() -> None:
        try:
            with state.lock:
                _refresh_apply_now(state)
        except Exception:
            pass

    threading.Thread(target=work, name="apply-now-follow-game", daemon=True).start()


# Every handler that can change a config file CS2 reads. After any of them
# succeeds the in-game apply file is rewritten, so the apply key always
# brings in the latest state.
_CONFIG_WRITERS = {
    _script_delete, _script_restore,
    _apply, _revert, _cfg_save, _cfg_plugin_toggle, _cfg_plugin_bind,
    _cfg_plugin_set_state, _cfg_bind, _cfg_bind_user, _cfg_settings_apply,
    _cfg_apply_script_install, _cfg_layouts_pin, _cfg_layouts_apply,
    _cfg_layouts_default, _cfg_layouts_create, _cfg_layouts_copy,
    _cfg_layouts_delete, _cfg_layouts_remove, _cfg_layouts_import,
    _cfg_layouts_sync_pull, _cfg_starter, _cfg_convert, _cfg_polish_apply,
    _cfg_rename_apply, _goxlr_bind, _profile_use, _scriptgen_save,
    _configs_prepare, _firstrun_finish, _ingame_resolve, _history_answer,
    _aim_match_apply, _quick_setup, _brightness_answer,
}


def make_handler(state: State):
    from . import workbench

    routes_get: Dict[str, Callable[[], Dict[str, Any]]] = {}
    routes_post: Dict[str, Callable[[State, Dict[str, Any]], Dict[str, Any]]] = {
        "/api/plan": _plan_payload,
        "/api/configs/prepare": _configs_prepare,
        "/api/configs/import/pick": _configs_import_pick,
        "/api/configs/import/preview": _configs_import_preview,
        "/api/apply": _apply,
        "/api/nvidia": _nvidia_panel,
        "/api/nvidia/set": _nvidia_set,
        "/api/revert": _revert,
        "/api/backups": _backups,
        "/api/play": _play,
        "/api/play/stop": _play_stop,
        "/api/play/fix": _play_fix,
        "/api/ingame": _ingame,
        "/api/ingame/ack": _ingame_ack,
        "/api/ingame/resolve": _ingame_resolve,
        "/api/brightness/check": _brightness_check,
        "/api/brightness/answer": _brightness_answer,
        "/api/history": _history,
        "/api/history/answer": _history_answer,
        "/api/history/later": _history_later,
        "/api/history/review": _history_review,
        "/api/prefs": _save_prefs,
        "/api/cfg/scan": _cfg_scan,
        "/api/cfg/tree": _cfg_tree,
        "/api/cfg/file": _cfg_file,
        "/api/cfg/save": _cfg_save,
        "/api/cfg/plugins": _cfg_plugins,
        "/api/cfg/plugin/toggle": _cfg_plugin_toggle,
        "/api/cfg/plugin/bind": _cfg_plugin_bind,
        "/api/cfg/plugin/state": _cfg_plugin_set_state,
        "/api/cfg/keys": _cfg_keys,
        "/api/cfg/key/options": _cfg_key_options,
        "/api/cfg/bind": _cfg_bind_user,
        "/api/scriptgen/steps": _scriptgen_steps,
        "/api/scriptgen/check": _scriptgen_check,
        "/api/scriptgen/save": _scriptgen_save,
        "/api/scripts/delete": _script_delete,
        "/api/scripts/restore": _script_restore,
        "/api/scripts/trash": _script_trash,
        "/api/scriptgen/saved": _scriptgen_saved,
        "/api/cfg/settings": _cfg_settings,
        "/api/cfg/settings/apply": _cfg_settings_apply,
        "/api/cfg/apply-script/status": _cfg_apply_script_status,
        "/api/cfg/apply-script/install": _cfg_apply_script_install,
        "/api/cfg/apply-now/status": _apply_now_status,
        "/api/cfg/apply-now/key": _apply_now_key,
        "/api/cfg/layouts/status": _cfg_layouts_status,
        "/api/cfg/layouts/pin": _cfg_layouts_pin,
        "/api/cfg/layouts/apply": _cfg_layouts_apply,
        "/api/cfg/layouts/default": _cfg_layouts_default,
        "/api/cfg/layouts/profiles": _cfg_layouts_profiles,
        "/api/cfg/layouts/create": _cfg_layouts_create,
        "/api/cfg/layouts/copy": _cfg_layouts_copy,
        "/api/cfg/layouts/delete": _cfg_layouts_delete,
        "/api/cfg/layouts/remove": _cfg_layouts_remove,
        "/api/cfg/layouts/export": _cfg_layouts_export,
        "/api/cfg/layouts/import": _cfg_layouts_import,
        "/api/cfg/layouts/sync/push": _cfg_layouts_sync_push,
        "/api/cfg/layouts/sync/pull": _cfg_layouts_sync_pull,
        "/api/cfg/suggest": _cfg_suggest,
        "/api/cfg/browse": _cfg_browse,
        "/api/cfg/source": _cfg_source,
        "/api/cfg/starter": _cfg_starter,
        "/api/focus": _focus,
        "/api/net": _net,
        "/api/net/start": _net_start,
        "/api/servers/ping/start": _servers_ping_start,
        "/api/servers/lock/prepare": _servers_lock_prepare,
        "/api/servers/lock/change": _servers_lock_change,
        "/api/servers/lock/cancel": _servers_lock_cancel,
        "/api/servers/log/enable": _servers_log_enable,
        "/api/audio": _audio,
        "/api/audio/pin": _audio_pin,
        "/api/goxlr": _goxlr,
        "/api/goxlr/switch": _goxlr_switch,
        "/api/goxlr/bind": _goxlr_bind,
        "/api/goxlr/setup/use": _goxlr_setup_use,
        "/api/fix/survey": _fix_survey,
        "/api/fix/run": _fix_run,
        "/api/temps/elevate": _temps_elevate,
        "/api/cfg/convert": _cfg_convert,
        "/api/cfg/check": _cfg_check,
        "/api/cfg/polish": _cfg_polish_apply,
        "/api/cfg/rename": _cfg_rename_preview,
        "/api/cfg/rename/apply": _cfg_rename_apply,
        "/api/cfg/behaviour": _cfg_behaviour_preview,
        "/api/gpu": _gpu,
        "/api/display/refresh": _display_refresh,
        "/api/display/fill": _display_fill,
        "/api/customres": _customres,
        "/api/aimmatch": _aim_match,
        "/api/aimmatch/apply": _aim_match_apply,
        "/api/customres/create": _customres_create,
        "/api/quicksetup": _quick_setup,
        "/api/env": _environment,
        "/api/profile": _profile,
        "/api/profile/use": _profile_use,
        "/api/demos": _demos,
        "/api/demos/resolve": _demo_resolve,
        "/api/demos/stats": _demo_stats,
        "/api/demos/utility": _demo_utility,
        "/api/demos/identities": _demo_identities,
        "/api/faceit": _faceit,
        "/api/faceit/forget": _faceit_forget,
        "/api/stats": _stats,
        "/api/stats/steam": _stats_steam,
        "/api/stats/match": _stats_match,
        "/api/stats/rivals": _stats_rivals,
        "/api/stats/replay": _stats_replay,
        "/api/stats/player": _stats_player,
        "/api/stats/open": _stats_open,
        "/api/steam/connect": _steam_connect,
        "/api/match/state": _match_state,
        "/api/match/accept": _match_accept,
        "/api/match/dismiss": _match_dismiss,
        "/api/match/settings": _match_settings,
        "/api/faceit/apps": _faceit_apps,
        "/api/apps": _apps,
        "/api/apps/set": _apps_set,
        "/api/apps/launch": _apps_launch,
        "/api/faceit/apps/set": _faceit_apps_set,
        "/api/faceit/apps/launch": _faceit_apps_launch,
        "/api/demos/get": _demo_get,
        "/api/demos/cancel": _demo_cancel,
        "/api/demos/waiting": _demo_waiting,
        "/api/demos/page": _demo_page,
        "/api/demos/pick": _demo_pick,
        "/api/firstrun": _firstrun,
        "/api/thispc": _this_pc,
        "/api/thispc/screen": _this_pc_screen,
        "/api/firstrun/finish": _firstrun_finish,
        "/api/helper": _helper_status,
        "/api/helper/install": _helper_install,
        "/api/sync": _sync_status,
        "/api/sync/now": _sync_now,
        "/api/sync/auto": _sync_auto,
        "/api/cloud": _cloud,
        "/api/cloud/login": _cloud_login,
        "/api/cloud/poll": _cloud_poll,
        "/api/cloud/cancel": _cloud_cancel,
        "/api/cloud/password": _cloud_password,
        "/api/cloud/logout": _cloud_logout,
        "/api/wingraphics": _win_graphics,
        "/api/pcstate": _pc_state,
        "/api/pcstate/restore": _pc_state_restore,
        "/api/wingraphics/apply": _win_graphics_apply,
        "/api/crosshairx": _crosshairx,
        "/api/crosshairx/start": _crosshairx_start,
        "/api/crosshairx/display": _crosshairx_display,
        "/api/crosshairx/display/set": _crosshairx_display_set,
        "/api/companions": _companions,
        "/api/inventory": _inventory,
        "/api/inventory/inspect": _inventory_inspect,
        "/api/inventory/market": _inventory_market,
        "/api/skins/catalog": _skins_catalog,
        "/api/skins/music": _skins_music,
        "/api/skins/tool_status": _skins_tool_status,
        "/api/skins/tool_browse": _skins_tool_browse,
        "/api/skins/tool_set": _skins_tool_set,
        "/api/companions/browse": _companions_browse,
        "/api/companions/act": _companions_act,
        "/api/companions/start": _companions_start,
        "/api/setups": _setups,
        "/api/setups/act": _setups_act,
        "/api/setup/export": _setup_export,
        "/api/setup/inspect": _setup_inspect,
        "/api/setup/import": _setup_import,
        "/api/update": _update_status,
        "/api/update/check": _update_check,
        "/api/update/download": _update_download,
        "/api/update/install": _update_install,
        "/api/update/settings": _update_settings,
        "/api/quit": _quit,
        "/api/history": _history,
        "/api/overlay/tools": _overlay_tools,
        "/api/overlay/tool": _overlay_tool,
        "/api/overlay": _overlay,
        "/api/overlay/panel": _overlay_panel,
        "/api/overlay/settings": _overlay_settings,
        "/api/lineups/pictures": _lineups_pictures,
        "/api/rgb": _rgb,
        "/api/rgb/settings": _rgb_settings,
        "/api/mouse": _mouse,
        "/api/mouse/settings": _mouse_settings,
        "/api/mapsetups": _map_setups,
        "/api/mapsetups/set": _map_setups_set,
        "/api/workshop": _workshop,
    }

    routes_post.update(workbench.ROUTES)

    class Handler(BaseHTTPRequestHandler):
        server_version = f"cs2cfg/{__version__}"
        protocol_version = "HTTP/1.1"

        def log_message(self, *args) -> None:  # quiet; the CLI prints its own line
            pass

        # -- helpers --------------------------------------------------------
        def _host_ok(self) -> bool:
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
            return host in ALLOWED_HOSTS

        def _send_json(self, payload: Dict[str, Any], code: int = 200) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _send_file(self, path: Path) -> None:
            if not path.is_file():
                self._send_json({"error": "not found"}, 404)
                return
            data = path.read_bytes()
            if path.suffix == ".html":
                # The token is injected rather than fetched, so it never exists
                # at a URL another page could read.
                data = data.replace(b"__CS2CFG_TOKEN__", state.token.encode())
                data = data.replace(b"__CS2CFG_VERSION__", __version__.encode())
            kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            self.send_response(200)
            self.send_header("Content-Type", f"{kind}; charset=utf-8" if "text" in kind or "javascript" in kind else kind)
            # The page is one large text document, and the launcher is opened
            # on every start. Compressed it is a fraction of the size, and the
            # browser decompresses it in well under a millisecond.
            if path.suffix == ".html" and "gzip" in (self.headers.get("Accept-Encoding") or ""):
                data = gzip.compress(data, compresslevel=6)
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        # -- verbs ----------------------------------------------------------
        def do_GET(self) -> None:
            if not self._host_ok():
                self._send_json({"error": "host not allowed"}, 403)
                return

            path = self.path.split("?", 1)[0]
            if path == "/api/overlay/tools":
                if self.headers.get("X-CS2CFG-Token") != state.token:
                    self._send_json({"error": "bad or missing token"}, 403)
                    return
                with state.lock:
                    self._send_json({"ok": True, **_overlay_tools(state, {})})
                return
            if path in ("/", "/index.html"):
                self._send_file(WEB_ROOT / "index.html")
                return
            if path == "/workbench.js":
                self._send_file(WEB_ROOT / "workbench.js")
                return
            if path == "/workshop.js":
                self._send_file(WEB_ROOT / "workshop.js")
                return
            if path.startswith("/avatar/"):
                # Steam's cached picture for one account, served as-is.
                #
                # A file rather than base64 in /api/profile: the browser then
                # caches it and six accounts do not cost 100KB of JSON on every
                # poll. The id is matched against the accounts the scan found
                # rather than pasted into a path, so nothing outside the
                # avatar cache can be asked for.
                wanted = path[len("/avatar/"):].removesuffix(".png")
                state.refresh()
                match = next((u for u in state.users
                              if u.account_id == wanted), None)
                picture = match.avatar if match is not None else None
                if picture is None:
                    self._send_json({"error": "no picture"}, 404)
                    return
                data = picture.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(data)))
                # Steam replaces the file when the picture changes, so let the
                # browser keep it for a session but not beyond one.
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/map-art/"):
                # A map's real loading-screen picture, cut out of the player's
                # own CS2 files (cs2cfg.mapart). The id is checked against a
                # plain [a-z0-9_] pattern there, so no path can be asked for.
                # No CS2 here: the community picture set (mapart.online_picture);
                # 404 when neither has it: the page shows its drawn/plain card.
                from . import mapart
                from .paths import user_data_dir

                wanted = path[len("/map-art/"):].removesuffix(".png")
                try:
                    dir_vpk = _skins_vpk(state)
                except Exception:
                    dir_vpk = None
                art = mapart.picture(dir_vpk, user_data_dir(), wanted) or \
                    mapart.online_picture(user_data_dir(), wanted)
                if art is None:
                    self._send_json({"error": "no picture"}, 404)
                    return
                data = art.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mapart.content_type(data) or "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/map-logo/"):
                # A map's logo badge: CS2's own SVG (mapart.logo), else the
                # community copy (mapart.online_logo); 404 hides it on the page.
                from . import mapart
                from .paths import user_data_dir

                wanted = path[len("/map-logo/"):].rsplit(".", 1)[0]
                try:
                    dir_vpk = _skins_vpk(state)
                except Exception:
                    dir_vpk = None
                art = mapart.logo(dir_vpk, user_data_dir(), wanted) or \
                    mapart.online_logo(user_data_dir(), wanted)
                if art is None:
                    self._send_json({"error": "no logo"}, 404)
                    return
                data = art.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mapart.content_type(data) or "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/item-art/"):
                # An item's real inventory picture, cut out of the player's own
                # CS2 files (cs2cfg.econ). Only names the catalog itself handed
                # out are looked up, so no path can be asked for. 404 when CS2
                # is not here: the page shows its plain card.
                from . import econ, skins_catalog
                from .paths import user_data_dir

                wanted = path[len("/item-art/"):].removesuffix(".png")
                art = None
                try:
                    dir_vpk = _skins_vpk(state)
                    candidates = skins_catalog.pictures_for(dir_vpk, wanted)
                    art = econ.picture(dir_vpk, user_data_dir(), wanted, candidates)
                except Exception:  # noqa: BLE001 -- a missing picture is never an error
                    art = None
                if art is None:
                    self._send_json({"error": "no picture"}, 404)
                    return
                data = art.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/music-kit/"):
                # One part of a music kit's songs (the MVP song first), cut
                # from the player's own CS2 files. Only parts the kit really
                # has are served (cs2cfg.econ.song_parts).
                if self.headers.get("X-CS2CFG-Token") != state.token:
                    self._send_json({"error": "bad or missing token"}, 403)
                    return
                from . import econ

                bits = path[len("/music-kit/"):].split("/")
                found = None
                if len(bits) == 2 and all(re.fullmatch(r"[A-Za-z0-9_\-]{1,80}", b) for b in bits):
                    try:
                        found = econ.song(_skins_vpk(state), bits[0], bits[1])
                    except Exception:  # noqa: BLE001
                        found = None
                if found is None:
                    self._send_json({"error": "This song part could not be read from your game files."}, 404)
                    return
                data, kind = found
                self.send_response(200)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/mode-icon/"):
                # A game mode's own icon from the player's CS2 files
                # (cs2cfg.mapart.mode_icon); only a fixed list of modes.
                from . import mapart
                from .paths import user_data_dir

                wanted = path[len("/mode-icon/"):].removesuffix(".svg")
                try:
                    dir_vpk = _skins_vpk(state)
                except Exception:
                    dir_vpk = None
                icon = mapart.mode_icon(dir_vpk, user_data_dir(), wanted)
                if icon is None:
                    self._send_json({"error": "no icon"}, 404)
                    return
                data = icon.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/svg+xml")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.send_header("Content-Security-Policy", "script-src 'none'")
                self.end_headers()
                self.wfile.write(data)
                return
            if path.startswith("/companion-icon/"):
                # A companion's own icon, pulled out of its executable and
                # cached. Matched against this account's own companions
                # rather than trusted from the path, the same reasoning as
                # the avatar route above: nothing outside the cache this
                # application built for itself can be asked for.
                # profiles is already a module-level import; re-importing it
                # here too would make it a local name for all of do_GET and
                # break every other branch's reference to the global.
                from . import companions
                from .cli import load_prefs

                wanted = path[len("/companion-icon/"):].removesuffix(".png")
                ui = profiles.ui_for(load_prefs(), _active_account(state))
                match = next((c for c in companions.listed(ui)
                             if c["id"] == wanted), None)
                icon = companions.extract_icon(match["exe"]) if match else None
                if icon is None:
                    self._send_json({"error": "no icon"}, 404)
                    return
                data = icon.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/skins/render":
                # A live export, not a file this server has: the viewer
                # tool the user installed runs once per request and the
                # bytes it produced are handed over and forgotten -- see
                # cs2cfg.skin_render for why nothing here is ever cached
                # to disk. Slow enough (a real subprocess) that this is
                # deliberately outside state.lock, the same reasoning as
                # the avatar and companion-icon routes above.
                #
                # Everything below is one broad try: a route that calls out
                # to an external process and parses a VPK has plenty of ways
                # to fail that are not steam.SteamError or RenderError (the
                # game mid-update and briefly locking the VPK, for one), and
                # an exception that reaches socketserver uncaught just drops
                # the connection -- which the browser reports as "Failed to
                # fetch" with no explanation. A clear 500 is always better.
                try:
                    from . import skin_render, skins_catalog
                    from .cli import load_prefs

                    query = parse_qs(self.path.split("?", 1)[1] if "?" in self.path else "")
                    weapon_class = (query.get("weapon") or [""])[0]
                    paintkit = (query.get("paintkit") or [""])[0]

                    prefs = load_prefs()
                    tool = skin_render.tool_path(prefs)
                    if tool is None:
                        self._send_json({"error": "no 3D viewer tool is set up"}, 409)
                        return
                    vpk_path = _skins_vpk(state)
                    items = skins_catalog.build(vpk_path)
                    combo = next((it for it in items if it["weapon_class"] == weapon_class
                                 and it["paintkit"] == paintkit), None)
                    if combo is None:
                        self._send_json({"error": "no such weapon/finish combination"}, 404)
                        return
                    data = skin_render.render(vpk_path, combo["model"], tool)
                except (steam.SteamError, skins_catalog.CatalogError, skin_render.RenderError) as exc:
                    self._send_json({"error": str(exc)}, 500)
                    return
                except Exception as exc:  # see the comment above
                    self._send_json({"error": f"{type(exc).__name__}: {exc}"}, 500)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "model/gltf-binary")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/skins/texture":
                # The actual paint, which the model export above never
                # carries -- a skin's colour lives in a separate file CS2
                # composites on at runtime (see cs2cfg.skin_render.texture_path),
                # not in the weapon model itself. 404 here is a normal
                # answer, not a failure: plenty of combos resolve to no
                # identifiable texture, and the page shows the bare model
                # rather than treating that as an error. Everything else is
                # one broad try, for the same reason as the render route
                # above -- an uncaught exception here drops the connection
                # rather than answering it, which the browser just reports
                # as "Failed to fetch".
                try:
                    from . import skin_render, skins_catalog
                    from .cli import load_prefs

                    query = parse_qs(self.path.split("?", 1)[1] if "?" in self.path else "")
                    weapon_class = (query.get("weapon") or [""])[0]
                    paintkit = (query.get("paintkit") or [""])[0]

                    prefs = load_prefs()
                    tool = skin_render.tool_path(prefs)
                    if tool is None:
                        self._send_json({"error": "no 3D viewer tool is set up"}, 409)
                        return
                    vpk_path = _skins_vpk(state)
                    items = skins_catalog.build(vpk_path)
                    combo = next((it for it in items if it["weapon_class"] == weapon_class
                                 and it["paintkit"] == paintkit), None)
                    if combo is None:
                        self._send_json({"error": "no such weapon/finish combination"}, 404)
                        return
                    resolved = skin_render.texture_path(vpk_path, tool, weapon_class, paintkit)
                    if resolved is None:
                        self._send_json({"error": "no texture could be identified for that finish"}, 404)
                        return
                    data = skin_render.render_texture(vpk_path, resolved.path, tool)
                except (steam.SteamError, skins_catalog.CatalogError, skin_render.RenderError) as exc:
                    self._send_json({"error": str(exc)}, 500)
                    return
                except Exception as exc:  # see the comment above
                    self._send_json({"error": f"{type(exc).__name__}: {exc}"}, 500)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                # Whether this is a small pattern meant to repeat (the
                # "Gunsmith" patina finishes) or one image mapped once over
                # the whole weapon (everything else) -- see
                # cs2cfg.skin_render.TextureInfo. The page needs this to
                # pick the right texture wrap mode; tiling the wrong kind
                # produces a shattered-looking mess, not just a soft error.
                self.send_header("X-Texture-Tiled", "1" if resolved.tiled else "0")
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/play/status":
                # Deliberately outside state.lock: the page polls this every
                # second and must never block behind a slow operation.
                # Whether the game and the overlay are up, every time. Both
                # are cached reads, and both have to be answered even when
                # this application did not start them: a game launched from
                # Steam directly, or left running when a previous watch ended,
                # is still a game that must not be started a second time.
                from . import crosshairx

                live = {"game_running": steam.cs2_running_recent(),
                        "overlay_running": crosshairx.running()}

                # The desktop, if a launch narrowed it and never gave it back.
                # Here because this is the one thing that runs whether or not
                # this application is the one that started the game, and a
                # desktop stuck at 1550x1440 is worse than anything else this
                # application could be getting wrong. Costs one failed stat on
                # a normal tick.
                from . import deskmode

                try:
                    put_back = deskmode.tidy(live["game_running"])
                except Exception:
                    put_back = {}
                if put_back.get("restored"):
                    live["desktop_restored"] = put_back.get("detail", "")

                # ...and anything else that was armed for a launch which is
                # now over. Same rule as the desktop: the game is not running,
                # so nothing should still be waiting for it.
                try:
                    live.update(_stand_down(state, live["game_running"]))
                except Exception:
                    pass
                _apply_now_follow_game(state, live["game_running"])
                if state.launch is None:
                    self._send_json({"ok": True, "phase": "idle", "active": False,
                                     "lines": [], **live})
                else:
                    self._send_json({"ok": True, **state.launch.snapshot(), **live})
                return
            if path == "/api/monitor":
                # Read-only and cheap: CPU and memory come from ctypes calls,
                # and the GPU query is cached, so this is safe to poll.
                from . import monitor

                from . import temps

                payload = {"ok": True, **monitor.shared().sample()}
                # Read from a cache refreshed on its own thread, so a poll that
                # happens every second never waits on a PowerShell start.
                payload["temps"] = temps.as_dict(temps.shared().read())
                watcher = _ingame_watcher(state)
                if watcher is not None:
                    payload["ingame"] = watcher.summary()
                # Whether the game is up decides whether the page may take the
                # screen back: doing that mid-match would drop somebody out of
                # a round, which is worse than anything it could be telling
                # them. Cached, because this poll runs every second.
                payload["cs2_running"] = steam.cs2_running_recent(4.0)
                self._send_json(payload)
                return
            if path == "/api/gpu":
                from . import displays, nvidia, scaling

                self._send_json({
                    "ok": True,
                    "nvidia": nvidia.as_dict(nvidia.probe(("cs2.exe", "csgo.exe"))),
                    "displays": displays.summary(),
                    "scaling": scaling.summary(),
                })
                return
            if path == "/api/prefs":
                from .cli import load_prefs, save_prefs

                account = _active_account(state)
                prefs = load_prefs()
                # A first run still has everything in the shared half; move it
                # onto the account it was describing before handing it over.
                if profiles.migrate(prefs, account):
                    save_prefs(prefs)
                self._send_json({"ok": True,
                                 "ui": profiles.ui_for(prefs, account),
                                 # What CS2 itself is set to, for a first run
                                 # that has no stored choice to restore.
                                 "cs2_mode": _cs2_mode(state, account)})
                return
            if path == "/api/scan":
                try:
                    with state.lock:
                        state.refresh(rescan="rescan=1" in self.path)
                        self._send_json({"ok": True, **_machine_payload(state.machine, state)})
                except (ProbeError, steam.SteamError) as exc:
                    self._send_json({"ok": False, "error": str(exc)}, 500)
                return

            if path == "/api/verification":
                with state.lock:
                    self._send_json(_verification(state))
                return

            if path == "/api/servers/ping":
                with state.lock:
                    self._send_json({"ok": True, **_servers_ping(state, {})})
                return

            if path == "/api/servers/lock":
                with state.lock:
                    self._send_json({"ok": True, **_servers_lock(state, {})})
                return

            candidate = (WEB_ROOT / path.lstrip("/")).resolve()
            if WEB_ROOT.resolve() in candidate.parents:
                self._send_file(candidate)
                return
            self._send_json({"error": "not found"}, 404)

        def do_POST(self) -> None:
            if self.path.split("?", 1)[0] == "/api/stats/gsi":
                from .matchlog import MAX_BODY as STATS_MAX

                # Same rules as the overlay feed: CS2's cfg secret, loopback
                # only, size checked before reading.
                self.close_connection = True
                if not self._host_ok() or self.client_address[0] != "127.0.0.1":
                    self._send_json({"error": "host not allowed"}, 403)
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if self.headers.get("Transfer-Encoding") or not 0 < length <= STATS_MAX:
                        self._send_json({"error": "invalid body size"}, 413)
                        return
                    self.connection.settimeout(2)
                    raw = self.rfile.read(length)
                    if len(raw) != length:
                        raise ValueError("Incomplete GSI body")
                    _stats_receive(state, raw)
                except PermissionError:
                    self._send_json({"error": "invalid GSI token"}, 403)
                except (ValueError, OSError):
                    self._send_json({"error": "invalid GSI body"}, 400)
                else:
                    self._send_json({"ok": True})
                return
            if self.path.split("?", 1)[0] == "/api/overlay/gsi":
                from .overlay.gsi import MAX_BODY

                # Valve uses its cfg secret rather than the browser API token.
                # Reject before reading, then close so excess bytes cannot be reused.
                self.close_connection = True
                if not self._host_ok() or self.client_address[0] != "127.0.0.1":
                    self._send_json({"error": "host not allowed"}, 403)
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if self.headers.get("Transfer-Encoding") or not 0 < length <= MAX_BODY:
                        self._send_json({"error": "invalid body size"}, 413)
                        return
                    self.connection.settimeout(2)
                    raw = self.rfile.read(length)
                    if len(raw) != length:
                        raise ValueError("Incomplete GSI body")
                    state.overlay.receive_gsi(raw)
                except PermissionError:
                    self._send_json({"error": "invalid GSI token"}, 403)
                except (ValueError, OSError):
                    self._send_json({"error": "invalid GSI body"}, 400)
                else:
                    self._send_json({"ok": True})
                return
            # Drain the body first, before any check that might reject the
            # request. On a keep-alive connection an unread body stays in the
            # socket and gets parsed as the start of the next request, which
            # shows up as a bogus 501 on some later, innocent call.
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            raw = self.rfile.read(length) if length > 0 else b""

            if not self._host_ok():
                self._send_json({"error": "host not allowed"}, 403)
                return
            if self.headers.get("X-CS2CFG-Token") != state.token:
                self._send_json({"error": "bad or missing token"}, 403)
                return

            handler = routes_post.get(self.path.split("?", 1)[0])
            if handler is None:
                self._send_json({"error": "not found"}, 404)
                return

            try:
                body = json.loads(raw or b"{}")
            except json.JSONDecodeError:
                self._send_json({"error": "body was not JSON"}, 400)
                return

            try:
                # Local GoXLR I/O has its own nonblocking operation lock. A
                # disconnected mixer must not hold up other UI requests.
                if handler in (_goxlr, _goxlr_switch, _goxlr_setup_use, _configs_import_pick, _inventory, _demo_utility):
                    self._send_json({"ok": True, **handler(state, body)})
                else:
                    with state.lock:
                        reply = {"ok": True, **handler(state, body)}
                        if handler in _CONFIG_WRITERS and reply.get("ok"):
                            _refresh_apply_now(state)
                        self._send_json(reply)
            except (ProbeError, steam.SteamError, ValueError) as exc:
                self._send_json({"ok": False, "error": str(exc)}, 400)
            except Exception as exc:  # surfaced in the page, not swallowed
                self._send_json({
                    "ok": False,
                    "error": f"{type(exc).__name__}: {exc}",
                    "trace": traceback.format_exc(limit=6),
                }, 500)

    return Handler


def _history_watchers(state: State) -> None:
    from . import history, nvwatch, sessionwatch

    _APP_STATE["state"] = state

    def game_closed() -> None:
        # Read CS2's settings files the moment the game is gone, so the review
        # has the game's own changes in it rather than waiting for the timer.
        try:
            with state.lock:
                watcher = _ingame_watcher(state)
            if watcher is not None:
                watcher.check_now()
        except Exception:
            pass
        try:
            from . import mapconfig

            watch = mapconfig.shared()
            if watch is not None:
                watch.game_closed()
                from . import workshop

                workshop.game_closed(watch.scan())
        except Exception:
            pass

    def nvidia_moved(items: List[Dict[str, Any]]) -> None:
        history.add_event("nvidia", items)
        if not sessionwatch.game_running():
            history.request_review()

    try:
        sessionwatch.start(on_closed=game_closed)
    except Exception:
        pass
    try:
        nvwatch.Watcher(nvidia_moved).start()
    except Exception:
        pass


def serve(port: int = 8765, cfg_folder: str = "mrwhiteer",
          cfg_name: str = "autoperf.vcfg") -> Tuple[ThreadingHTTPServer, State]:
    state = State(cfg_folder, cfg_name)
    # Read real firewall state at startup, even if the Play tab is never opened.
    # This worker reads local state and drains explicitly queued changes after CS2 closes.
    _server_lock_service(state)

    # Pick the sound pin up now rather than when somebody first opens the page.
    # The whole promise is that the devices stay put; a keeper that only starts
    # once the settings tab has been visited would miss exactly the case it is
    # for -- the machine that reset its audio while the app sat in the tray.
    try:
        from . import audio

        audio.shared().set_pin(_audio_pin_from_prefs())
    except Exception:
        pass                    # never let a sound preference stop the app

    # The hardware graph on the System page keeps its own history from the
    # moment the app starts, so it opens full rather than filling in from
    # the right. The last two minutes survive a restart too.
    try:
        from . import monitor, paths

        monitor.shared().start(paths.user_data_dir() / monitor.HISTORY_FILE)
    except Exception:
        pass

    # Sensors that need administrator, read through the helper setup put in
    # place. Started here because it no longer costs a prompt.
    try:
        from . import elevated, temps

        if elevated.ready():
            temps.start_helper()
    except Exception:
        pass

    # The change history's two outside eyes: CS2 closing (however it was
    # closed) and NVIDIA's settings file moving.
    _history_watchers(state)

    # Settings follow the Steam account between PCs without a button. The
    # loop does nothing until somebody is signed in, and never raises.
    try:
        _sync_loop(state).start()
    except Exception:
        pass

    class AppServer(ThreadingHTTPServer):
        def server_close(self) -> None:
            try:
                state.overlay.stop()
                state.rgb.stop()
            finally:
                super().server_close()

    server = AppServer(("127.0.0.1", port), make_handler(state))
    server.daemon_threads = True
    from .cli import load_prefs
    from .overlay.settings import read as overlay_settings

    def overlay_install():
        if state.cs2_install is None:
            try:
                state.cs2_install = steam.find_cs2_install(state.steam_root or steam.find_steam_root())
            except steam.SteamError:
                return None
        return state.cs2_install

    state.overlay.bind_gsi(overlay_install, server.server_address[1])
    _stats_setup(state, overlay_install, server.server_address[1])
    try:
        _map_setup_start(state)
    except Exception:
        pass
    state.overlay.configure(overlay_settings(load_prefs().get("ui")))
    threading.Thread(target=_overlay_keep_sound, args=(state,),
                     name="overlay-sound", daemon=True).start()
    try:
        from .rgb import read_settings as rgb_settings

        state.rgb.configure(rgb_settings(load_prefs().get("ui")))
    except Exception:
        pass                    # lighting is never worth failing to start over
    try:
        from .mouse import read_settings as mouse_settings

        # The mouse keeps a speed in its own memory, but a new mouse, a new
        # PC or the maker's app may have changed it: put the choice back.
        state.mouse.apply_later(mouse_settings(load_prefs().get("ui")))
    except Exception:
        pass
    return server, state
