"""Desktop application shell.

Runs the existing web interface inside a native window instead of a browser
tab, so it behaves like an ordinary Windows program: its own taskbar entry,
title, and icon; no terminal; no separately managed server.

How it holds together:

* The HTTP server binds ``127.0.0.1`` on an **ephemeral port**, so two copies
  can never collide over a fixed one and nothing is exposed to the network.
* A named mutex enforces a single instance. A second launch does not start a
  rival server -- it raises the window that is already open and exits.
* The server is a daemon thread owned by the window. Closing the window shuts
  it down; there is no background service left running afterwards.
* If the native window cannot be created, it falls back to a chromeless browser
  window rather than failing outright, and says which it used.
"""

from __future__ import annotations

import ctypes
import os
import socket
import sys
import threading
import traceback
import webbrowser
from ctypes import wintypes
from pathlib import Path
from typing import Callable, Optional, Tuple

from . import __version__, appicon, webui
from .paths import app_dir, is_frozen, storage_kind, user_data_dir

APP_NAME = "CS2 Launcher"

# How Windows identifies this application to itself. It decides the name and
# the icon at the head of a notification, which is why it is here: without it
# Windows falls back to the executable's filename and a blank icon, so a
# notification about "CS2 Launcher" arrived titled "CS2 Launcher.exe" with
# nothing beside it.
#
# Windows resolves the name and icon by matching this against a Start Menu
# shortcut carrying the same id, which the installer sets. A portable copy has
# no shortcut to match, so it keeps the filename -- there is nowhere for
# Windows to read a nicer one from, and there is no inventing one.
APP_USER_MODEL_ID = "MrWhiteER.CS2Launcher"


def _claim_identity() -> bool:
    """Tell Windows who this process is, before any window exists.

    Has to happen before the first window or notification, because Windows
    works the identity out once and then keeps it.
    """
    if sys.platform != "win32":
        return False
    try:
        import ctypes

        set_id = ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID
        set_id.argtypes = [ctypes.c_wchar_p]
        return set_id(APP_USER_MODEL_ID) == 0
    except Exception:
        # Cosmetic. A launcher that refuses to start because it could not name
        # itself would be a poor trade.
        return False
WINDOW_TITLE = f"{APP_NAME} — cs2-autoconfig"
MUTEX_NAME = "Global\\cs2-autoconfig-desktop-singleton"

ERROR_ALREADY_EXISTS = 183


class StartupError(RuntimeError):
    """The application could not start, with a reason worth showing."""


# ---------------------------------------------------------------------------
# Single instance
# ---------------------------------------------------------------------------

class SingleInstance:
    """A named mutex held for the lifetime of the process."""

    def __init__(self, name: str = MUTEX_NAME) -> None:
        self.name = name
        self.handle = None
        self.already_running = False

    def acquire(self) -> bool:
        try:
            kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel32.CreateMutexW.restype = wintypes.HANDLE
            kernel32.CreateMutexW.argtypes = [wintypes.LPCVOID, wintypes.BOOL, wintypes.LPCWSTR]
            self.handle = kernel32.CreateMutexW(None, False, self.name)
            self.already_running = ctypes.get_last_error() == ERROR_ALREADY_EXISTS
        except (OSError, AttributeError):
            # Not Windows, or the call is unavailable. Better to allow a second
            # instance than to refuse to start at all.
            self.already_running = False
        return not self.already_running

    def release(self) -> None:
        if self.handle:
            try:
                ctypes.WinDLL("kernel32").CloseHandle(self.handle)
            except OSError:
                pass
            self.handle = None


def focus_existing_window(title_fragment: str = APP_NAME,
                          same_process: bool = False,
                          include_hidden: bool = False) -> bool:
    """Bring a window of this application to the front.

    ``same_process`` restricts the search to windows this process owns. The
    single-instance path wants the opposite -- it is looking for the *other*
    copy, which is the whole point -- but anything raising the window on its
    own behalf must not reach across processes: run from source with a copy
    of the installed app also open, a title match finds that one and yanks an
    unrelated window to the front. With this set, a session that owns no
    window (the interface open in an ordinary browser tab) simply raises
    nothing, which is the honest answer.

    ``include_hidden`` keeps windows that are not on screen. Closing to the
    notification area hides the window rather than destroying it, so the one
    copy worth finding -- the one somebody is trying to reopen by starting the
    application again -- is exactly the one a visibility test throws away.
    Only the single-instance path asks for this; anything raising a window to
    show somebody something still wants one that is on screen.
    """
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
    except OSError:
        return False

    # Every match, not the first: a title containing the application's name
    # is not the same thing as the application's window. Its own error boxes
    # are called "CS2 Launcher could not start", and the graphics layer leaves
    # a helper called "GDI+ Window (CS2 Launcher.exe)" lying around. Raising
    # either of those instead of the window is worse than raising nothing,
    # and raising a stale error dialog is exactly what happened.
    found: list = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def callback(hwnd, _lparam):
        length = user32.GetWindowTextLengthW(hwnd)
        if not length:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        if title_fragment.lower() not in buffer.value.lower():
            return True
        if not include_hidden and not user32.IsWindowVisible(hwnd):
            return True
        if same_process:
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value != os.getpid():
                return True
        name = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, name, 256)
        found.append((hwnd, buffer.value, name.value))
        return True

    user32.EnumWindows(callback, 0)

    DIALOG = "#32770"
    real = [(hwnd, title) for hwnd, title, cls in found
            if cls != DIALOG and "GDI+" not in title]
    if not real:
        return False

    # The window's actual title first, and any other survivor after it.
    best = next((hwnd for hwnd, title in real if title == WINDOW_TITLE), real[0][0])
    return _to_front(user32, best)


class _FlashInfo(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.UINT), ("hwnd", wintypes.HWND),
                ("dwFlags", wintypes.DWORD), ("uCount", wintypes.UINT),
                ("dwTimeout", wintypes.DWORD)]


FLASHW_ALL = 0x00000003
FLASHW_TIMERNOFG = 0x0000000C


def _to_front(user32, hwnd) -> bool:
    """Actually raise a window, not merely ask to.

    Windows refuses ``SetForegroundWindow`` from a process that is not already
    foreground -- it is what stops background programs stealing the keyboard
    mid-sentence. The documented way to be allowed is to share an input queue
    with the window that currently holds focus, so this attaches to that
    thread for the length of the call and detaches straight after.

    When even that is refused -- a full-screen exclusive app owns the input --
    the window is flashed in the taskbar instead. Flashing is the fallback
    rather than the failure: the request was to get the player's attention,
    and a taskbar flash does that without fighting the OS.
    """
    # Shown before restored. A window closed to the notification area is
    # hidden rather than minimised, and SW_RESTORE alone leaves a hidden
    # window hidden -- it un-minimises, which is a different thing.
    user32.ShowWindow(hwnd, 5)          # SW_SHOW
    user32.ShowWindow(hwnd, 9)          # SW_RESTORE
    current = user32.GetForegroundWindow()
    if current == hwnd:
        return True

    ours = user32.GetWindowThreadProcessId(hwnd, None)
    theirs = user32.GetWindowThreadProcessId(current, None) if current else 0

    attached = bool(theirs and ours and theirs != ours
                    and user32.AttachThreadInput(theirs, ours, True))
    try:
        user32.BringWindowToTop(hwnd)
        raised = bool(user32.SetForegroundWindow(hwnd))
    finally:
        if attached:
            user32.AttachThreadInput(theirs, ours, False)

    if raised and user32.GetForegroundWindow() == hwnd:
        return True

    flash = _FlashInfo(ctypes.sizeof(_FlashInfo), hwnd,
                       FLASHW_ALL | FLASHW_TIMERNOFG, 0, 0)
    user32.FlashWindowEx(ctypes.byref(flash))
    return False


# ---------------------------------------------------------------------------
# Server lifecycle
# ---------------------------------------------------------------------------

def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class BackgroundServer:
    """The web UI's HTTP server, owned by the window rather than the user."""

    def __init__(self, cfg_folder: str, cfg_name: str, port: Optional[int] = None) -> None:
        self.port = port or _free_port()
        self.server, self.state = webui.serve(self.port, cfg_folder, cfg_name)
        self._thread: Optional[threading.Thread] = None

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/"

    def start(self) -> None:
        self._thread = threading.Thread(
            target=self.server.serve_forever, daemon=True, name="cs2cfg-http"
        )
        self._thread.start()

    def wait_until_ready(self, timeout: float = 10.0) -> bool:
        import time

        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                with socket.create_connection(("127.0.0.1", self.port), timeout=0.5):
                    return True
            except OSError:
                time.sleep(0.1)
        return False

    def stop(self) -> None:
        try:
            self.server.shutdown()
        except Exception:
            pass
        try:
            self.server.server_close()
        except Exception:
            pass
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3)


# ---------------------------------------------------------------------------
# Error reporting
# ---------------------------------------------------------------------------

def show_error(message: str, detail: str = "") -> None:
    """Report a startup failure somewhere the user will actually see it.

    A desktop launch has no console to print to, so a message box is the only
    place a failure is visible. Falls back to stderr when even that is not
    available.
    """
    body = message if not detail else f"{message}\n\n{detail}"
    try:
        ctypes.WinDLL("user32").MessageBoxW(
            None, body, f"{APP_NAME} could not start", 0x10 | 0x0
        )
        return
    except OSError:
        pass
    print(f"{APP_NAME} could not start: {body}", file=sys.stderr)


# ---------------------------------------------------------------------------
# Window
# ---------------------------------------------------------------------------

def _style_launcher_caption(window) -> None:
    """Use a dark, quiet Windows 11 caption and keep the native window buttons."""
    if sys.platform != "win32" or sys.getwindowsversion().build < 22000:
        return
    try:
        hwnd = window.native.Handle.ToInt64()
        set_attribute = ctypes.WinDLL("dwmapi").DwmSetWindowAttribute
        set_attribute.argtypes = [
            wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD,
        ]
        set_attribute.restype = ctypes.c_long
        dark = wintypes.BOOL(True)
        caption = wintypes.DWORD(0x241B14)  # COLORREF for #141B24.
        # The caption title is still available to Windows and accessibility.
        # Only its visible ink blends into the caption. The system draws the
        # icon, caption buttons, resize frame, and Snap controls separately.
        set_attribute(hwnd, 20, ctypes.byref(dark), ctypes.sizeof(dark))
        if set_attribute(hwnd, 35, ctypes.byref(caption), ctypes.sizeof(caption)) == 0:
            set_attribute(hwnd, 36, ctypes.byref(caption), ctypes.sizeof(caption))
    except (AttributeError, OSError, TypeError, ValueError, ctypes.ArgumentError):
        return


def _launch_webview(url: str, icon: Optional[Path], on_closed: Callable[[], None], overlay=None) -> bool:
    """Native window via pywebview. Returns False if unavailable."""
    try:
        import webview
    except ImportError:
        return False

    # The overlay plays its open sound when the hotkey shows it, before any
    # click inside the page; WebView2 would otherwise hold audio until one.
    flag = "--autoplay-policy=no-user-gesture-required"
    extra = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "")
    if flag not in extra:
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = (extra + " " + flag).strip()

    try:
        window = webview.create_window(
            WINDOW_TITLE,
            url,
            width=1180,
            height=860,
            min_size=(760, 560),
            confirm_close=False,
        )
        if getattr(window.events, "shown", None) is not None:
            window.events.shown += lambda: _style_launcher_caption(window)
        window.events.closed += on_closed
        from .overlay.panel import Panel

        service = overlay
        if service is not None:
            def open_tab(tab):
                window.load_url(url + "?tab=" + tab)
                window.show()

            panel = Panel(service, lambda: webview.create_window(
                "CS2 Auto Config — Overlay", url + "overlay-panel.html",
                width=1280, height=800, min_size=(480, 400), on_top=True,
                frameless=True, transparent=True, easy_drag=False,
                focus=True, background_color="#0c0812", confirm_close=False),
                keyboard=lambda: open_tab("keyboard"),
                setup=lambda: open_tab("settings"))
            service.panel = panel
            if service._hud:
                service._hud.on_panel = panel.toggle
            window.events.closed += panel.destroy
        _keep_running_in_the_tray(window, icon)
        _watch_for_matches(url)
        _watch_for_reviews(url)
        _watch_for_brightness(url)

        # The app's one Steam sign-in lives in windows of our own (steamweb).
        # Not private, so it is remembered between launches.
        from . import steamweb
        from .paths import user_data_dir

        steamweb.window_factory = lambda title, url, **kw: webview.create_window(
            title, url, **kw)
        kwargs = {"private_mode": False,
                  "storage_path": str(user_data_dir() / "webview")}
        if icon and icon.exists():
            kwargs["icon"] = str(icon)
        try:
            webview.start(**kwargs)
        except TypeError:
            # Older builds do not accept an icon argument.
            webview.start()
        return True
    except Exception:
        return False


def _keep_running_in_the_tray(window, icon: Optional[Path]) -> bool:
    """Make X put the window away rather than end the application.

    Closing the window while a game is being watched ends the watch, and with
    it the thing that gives the desktop mode back. Hiding costs nothing and
    keeps all of that alive.

    The application only behaves this way if the icon is actually there to
    bring it back. A window that refuses to close with nothing in the tray to
    close it from is a program somebody has to open Task Manager to be rid of,
    so every failure here leaves X closing the window as it always did.
    """
    if sys.platform != "win32":
        return False
    try:
        from .tray import Tray
    except Exception:
        return False

    state = {"quitting": False, "told": False}

    def open_window() -> None:
        try:
            window.show()
            window.restore()
        except Exception:
            pass
        # ...and to the front, not merely on screen. Done from in here
        # because this process owns the window: a copy reaching in from
        # outside can make it visible but cannot hand it the keyboard.
        try:
            focus_existing_window(same_process=True, include_hidden=True)
        except Exception:
            pass

    def quit_app() -> None:
        state["quitting"] = True
        try:
            icon_handle.stop()
        except Exception:
            pass
        try:
            window.destroy()
        except Exception:
            pass

    icon_handle = Tray(APP_NAME, icon, on_open=open_window, on_quit=quit_app)
    if not icon_handle.start():
        return False

    def put_away() -> None:
        try:
            window.hide()
        except Exception:
            return
        if not state["told"]:
            # Once. Saying it every time somebody closes the window would be
            # the kind of notification people turn off, and then the one time
            # it matters they do not see it.
            state["told"] = True
            icon_handle.notify(
                f"{APP_NAME} is still running",
                "It is in the notification area, bottom right. Click the icon to "
                "open it again, or right-click it to quit.")

    def on_closing():
        # Quit chose this, so let it happen.
        if state["quitting"]:
            return True
        # Hidden from a timer rather than from here. This runs inside the
        # window's own close handler, and hiding a WinForms window from inside
        # that handler re-enters it -- the call does not come back, the
        # handler never returns, and the close goes through as though nothing
        # had objected. Which is exactly what it did. Cancelling first and
        # hiding a moment later keeps the two apart.
        threading.Timer(0.05, put_away).start()
        return False             # cancels the close

    window.events.closing += on_closing
    return True


ALERT_TITLE = f"{APP_NAME} - Match found"


def _watch_for_matches(url: str) -> None:
    """Pop a small always-on-top window on the main monitor when a match is
    found in FACEIT or CS2. See cs2cfg/matchwatch.py for how it is noticed."""
    if sys.platform != "win32":
        return
    try:
        import webview

        from . import matchwatch
        from .cli import load_prefs
    except Exception:
        return

    matchwatch.set_enabled(bool(load_prefs().get("match_alert", True)))
    held = {"window": None}
    lock = threading.Lock()

    def close() -> None:
        with lock:
            win, held["window"] = held["window"], None
        try:
            from . import dimmer

            dimmer.hide()
        except Exception:
            pass
        if win is not None:
            try:
                win.destroy()
            except Exception:
                pass

    def open_alert() -> None:
        close()
        options = load_prefs()
        width, height = 460, 300
        try:
            user32 = ctypes.WinDLL("user32", use_last_error=True)
            # The primary monitor always starts at 0,0.
            screen_w = user32.GetSystemMetrics(0)
            screen_h = user32.GetSystemMetrics(1)
        except Exception:
            screen_w, screen_h = 1920, 1080
        x = max(0, (screen_w - width) // 2)
        y = max(0, int(screen_h * 0.28))
        # Every screen goes dark first; the alert then sits above the dim,
        # the one bright thing on any monitor.
        try:
            from . import dimmer

            dimmer.show()
        except Exception:
            pass
        try:
            win = webview.create_window(
                ALERT_TITLE, url.rstrip("/") + "/alert.html",
                width=width, height=height, x=x, y=y,
                resizable=False, frameless=True, on_top=bool(options.get("match_alert_on_top", True)),
                focus=True, confirm_close=False)
        except Exception:
            return
        with lock:
            held["window"] = win

        def raise_it() -> None:
            try:
                focus_existing_window(ALERT_TITLE, same_process=True)
            except Exception:
                pass
            # Above the dimming windows, which are topmost too.
            try:
                u32 = ctypes.WinDLL("user32", use_last_error=True)
                u32.FindWindowW.restype = wintypes.HWND
                u32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
                u32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND,
                                             ctypes.c_int, ctypes.c_int,
                                             ctypes.c_int, ctypes.c_int,
                                             wintypes.UINT]
                hwnd = u32.FindWindowW(None, ALERT_TITLE)
                if hwnd:
                    u32.SetWindowPos(hwnd, wintypes.HWND(-1), 0, 0, 0, 0,
                                     0x0001 | 0x0002 | 0x0040)  # NOSIZE|NOMOVE|SHOWWINDOW
            except Exception:
                pass
        try:
            win.events.shown += lambda: threading.Timer(0.15, raise_it).start()
        except Exception:
            pass
        try:
            import winsound

            if options.get("match_alert_sound", True):
                winsound.PlaySound("SystemExclamation",
                                   winsound.SND_ALIAS | winsound.SND_ASYNC)
        except Exception:
            pass

    def on_event(what, _alert) -> None:
        if what == "start":
            threading.Thread(target=open_alert, daemon=True).start()
        elif what == "end":
            threading.Thread(target=close, daemon=True).start()

    matchwatch.add_listener(on_event)
    matchwatch.start()


BRIGHTNESS_TITLE = f"{APP_NAME} - Brightness"


def _watch_for_brightness(url: str) -> None:
    """Offer to save a brightness changed in CS2 every time CS2 loses focus.

    A small card, bottom right of the main monitor, on top of whatever the
    player switched to. It never takes focus, makes no sound, and hides the
    moment CS2 is in front again, so it is never drawn over the game.
    CS2 may still be writing its settings file as it loses focus, so the
    check is tried again for a few seconds before giving up.
    """
    if sys.platform != "win32":
        return
    try:
        import webview

        from . import brightness
    except Exception:
        return

    held = {"window": None, "key": "", "hidden": False}
    lock = threading.Lock()
    generation = {"n": 0}

    def close() -> None:
        with lock:
            win, held["window"], held["key"] = held["window"], None, ""
        if win is not None:
            try:
                win.destroy()
            except Exception:
                pass

    def show(offer) -> None:
        with lock:
            win, key = held["window"], held["key"]
        if win is not None and key == offer.get("key"):
            try:
                win.show()
                _keep_on_top(BRIGHTNESS_TITLE)
            except Exception:
                pass
            return
        close()
        width, height = 380, 196
        try:
            user32 = ctypes.WinDLL("user32", use_last_error=True)
            area = wintypes.RECT()
            user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(area), 0)  # SPI_GETWORKAREA
            x, y = area.right - width - 18, area.bottom - height - 18
        except Exception:
            x, y = 1500, 860
        try:
            win = webview.create_window(
                BRIGHTNESS_TITLE, url.rstrip("/") + "/brightness.html",
                width=width, height=height, x=x, y=y, resizable=False,
                frameless=True, easy_drag=True, on_top=True, focus=False,
                background_color="#141b26", confirm_close=False)
        except Exception:
            return
        with lock:
            held["window"], held["key"] = win, str(offer.get("key") or "")
        try:
            win.events.shown += lambda: threading.Timer(
                0.15, lambda: _keep_on_top(BRIGHTNESS_TITLE)).start()
        except Exception:
            pass

    def left() -> None:
        generation["n"] += 1
        mine = generation["n"]

        def look() -> None:
            for _ in range(8):
                if mine != generation["n"]:
                    return              # back in the game, or left again
                try:
                    found = webui.brightness_now()
                except Exception:
                    return
                if found.get("state") == "offer":
                    # Switched straight to the launcher: its own card shows
                    # this already, one card is enough.
                    own = Path(sys.executable).name.lower()
                    if mine == generation["n"] and brightness.foreground_exe() != own:
                        show(found)
                    return
                if found.get("state") != "settling":
                    close()             # answered somewhere else, or no change
                    return
                threading.Event().wait(1.5)

        threading.Thread(target=look, daemon=True, name="cs2cfg-brightness-look").start()

    def back() -> None:
        generation["n"] += 1
        with lock:
            win = held["window"]
        if win is not None:
            try:
                win.hide()
            except Exception:
                pass

    brightness.add_listener(lambda what: threading.Thread(
        target=close, daemon=True).start() if what == "answered" else None)
    brightness.FocusWatch(left, back).start()


def _keep_on_top(title: str) -> None:
    """Topmost without activating, so the window in front keeps its focus."""
    try:
        u32 = ctypes.WinDLL("user32", use_last_error=True)
        u32.FindWindowW.restype = wintypes.HWND
        u32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        u32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                                     ctypes.c_int, ctypes.c_int, wintypes.UINT]
        hwnd = u32.FindWindowW(None, title)
        if hwnd:
            # NOSIZE | NOMOVE | NOACTIVATE | SHOWWINDOW
            u32.SetWindowPos(hwnd, wintypes.HWND(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0040)
    except Exception:
        pass


REVIEW_TITLE = f"{APP_NAME} - Check your changes"


def _watch_for_reviews(url: str) -> None:
    """Bring the change review up over everything once a game is over.

    Asked for by cs2cfg/history.py: when CS2 closes (however it closed) with
    changes waiting, or when NVIDIA's settings were changed outside the app.
    Styled and raised the same way as the match-found alert -- always on top,
    on the main monitor, the screens dimmed behind it, blinking until answered.
    """
    if sys.platform != "win32":
        return
    try:
        import webview

        from . import history
    except Exception:
        return

    held = {"window": None}
    lock = threading.Lock()

    def close() -> None:
        with lock:
            win, held["window"] = held["window"], None
        if win is None:
            return
        try:
            from . import dimmer

            dimmer.hide()
        except Exception:
            pass
        try:
            win.destroy()
        except Exception:
            pass

    def raise_it() -> None:
        try:
            focus_existing_window(REVIEW_TITLE, same_process=True)
        except Exception:
            pass
        try:
            u32 = ctypes.WinDLL("user32", use_last_error=True)
            u32.FindWindowW.restype = wintypes.HWND
            u32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
            u32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND,
                                         ctypes.c_int, ctypes.c_int,
                                         ctypes.c_int, ctypes.c_int,
                                         wintypes.UINT]
            hwnd = u32.FindWindowW(None, REVIEW_TITLE)
            if not hwnd:
                return
            # Above everything, the dimming windows included.
            u32.SetWindowPos(hwnd, wintypes.HWND(-1), 0, 0, 0, 0,
                             0x0001 | 0x0002 | 0x0040)  # NOSIZE|NOMOVE|SHOWWINDOW

            # And blink on the taskbar until it is looked at.
            class FLASHWINFO(ctypes.Structure):
                _fields_ = [("cbSize", wintypes.UINT), ("hwnd", wintypes.HWND),
                            ("dwFlags", wintypes.DWORD), ("uCount", wintypes.UINT),
                            ("dwTimeout", wintypes.DWORD)]

            info = FLASHWINFO(ctypes.sizeof(FLASHWINFO), hwnd,
                              0x3 | 0xC, 0, 0)  # FLASHW_ALL | FLASHW_TIMERNOFG
            u32.FlashWindowEx(ctypes.byref(info))
        except Exception:
            pass

    def open_review() -> None:
        with lock:
            already = held["window"]
        if already is not None:
            raise_it()
            return
        width, height = 760, 640
        try:
            user32 = ctypes.WinDLL("user32", use_last_error=True)
            screen_w = user32.GetSystemMetrics(0)
            screen_h = user32.GetSystemMetrics(1)
        except Exception:
            screen_w, screen_h = 1920, 1080
        x = max(0, (screen_w - width) // 2)
        y = max(0, (screen_h - height) // 2)
        try:
            from . import dimmer

            dimmer.show()
        except Exception:
            pass
        try:
            win = webview.create_window(
                REVIEW_TITLE, url.rstrip("/") + "/review.html",
                width=width, height=height, x=x, y=y, resizable=True,
                min_size=(560, 420), frameless=True, easy_drag=False,
                on_top=True, focus=True, confirm_close=False)
        except Exception:
            try:
                from . import dimmer

                dimmer.hide()
            except Exception:
                pass
            return
        with lock:
            held["window"] = win
        try:
            win.events.shown += lambda: threading.Timer(0.15, raise_it).start()
        except Exception:
            pass
        try:
            win.events.closed += lambda: close()
        except Exception:
            pass
        try:
            import winsound

            winsound.PlaySound("SystemExclamation",
                               winsound.SND_ALIAS | winsound.SND_ASYNC)
        except Exception:
            pass

    def on_event(what: str) -> None:
        if what == "review":
            threading.Thread(target=open_review, daemon=True).start()
        elif what == "closed":
            threading.Thread(target=close, daemon=True).start()

    history.add_listener(on_event)
    # Anything left unanswered from last time (the app was closed before it
    # was answered) is asked about once the app is up -- unless a game is on.
    def first_look() -> None:
        from . import sessionwatch

        if not sessionwatch.game_running():
            history.request_review()
    threading.Timer(8.0, first_look).start()


def _launch_browser_app_window(url: str) -> bool:
    """Fallback: a chromeless browser window via --app=.

    Not as good as a native window -- the icon and title come from the browser
    -- but it still opens without visible browser furniture and needs nothing
    installed beyond Edge, which ships with Windows.
    """
    import subprocess

    candidates = [
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
    ]
    for exe in candidates:
        if not exe.exists():
            continue
        try:
            subprocess.Popen([
                str(exe), f"--app={url}", "--window-size=1180,860",
                f"--user-data-dir={user_data_dir() / 'browser-profile'}",
            ])
            return True
        except OSError:
            continue
    return False


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def run(
    cfg_folder: str = "mrwhiteer",
    cfg_name: str = "autoperf.vcfg",
    port: Optional[int] = None,
    fallback_to_browser: bool = True,
) -> int:
    """Start the desktop application. Returns a process exit code."""
    instance = SingleInstance()
    if not instance.acquire():
        # Starting it again is how people reopen something they put away, so
        # the second copy's whole job is to fetch the first one back: out of
        # the notification area if that is where it went, off the taskbar if
        # it was minimised. Hidden windows are included for exactly that
        # reason -- after a close to the tray the window to find is not on
        # screen, and refusing to look at it is why this said "already
        # running" at somebody instead of doing the obvious thing.
        # Asked of the running copy first. It can show its own window
        # properly -- and so take focus -- where reaching in from here can
        # only make it visible. Raising it from out here stays as the answer
        # for a copy with no notification icon, which is every copy before
        # this feature existed and any that could not create one.
        summoned = False
        try:
            from .tray import summon

            summoned = summon()
        except Exception:
            summoned = False
        if summoned:
            # Post and leave. Reaching for the window as well deadlocks: the
            # raise attaches to the other copy's input queue, and that queue
            # is busy showing the window this very message asked for. The
            # copy that was summoned raises itself, which it can do properly
            # because it owns the window.
            return 0
        if not focus_existing_window(include_hidden=True):
            show_error(
                f"{APP_NAME} is already running.",
                "Its window could not be brought to the front. Look for it on the taskbar, or "
                "close the existing instance and try again.",
            )
        return 0

    # The PC settings the app changes are only in place while it runs: set
    # them again now, and start the watcher that gives them back when this
    # process ends, however it ends (cs2cfg/pcstate.py).
    try:
        from . import pcstate

        pcstate.on_app_start()
    except Exception:
        pass
    try:
        from . import launched

        launched.on_app_start()
    except Exception:
        pass

    server: Optional[BackgroundServer] = None
    try:
        try:
            server = BackgroundServer(cfg_folder, cfg_name, port)
            server.start()
        except OSError as exc:
            raise StartupError(
                "The local interface could not be started.",
            ) from exc

        if not server.wait_until_ready():
            raise StartupError(
                "The local interface did not come up in time.",
            )

        # Before the window, which is when Windows settles on what this
        # application is called and what it looks like.
        _claim_identity()

        icon = None
        try:
            icon = appicon.ensure_icon(user_data_dir())
        except OSError:
            pass

        closed = threading.Event()

        def on_closed() -> None:
            closed.set()

        opened = _launch_webview(server.url, icon, on_closed, overlay=server.state.overlay)

        if not opened and fallback_to_browser:
            if _launch_browser_app_window(server.url):
                opened = True
                # Nothing tells us when a browser window closes, so hold the
                # process open until the user stops it.
                print(f"{APP_NAME} is running at {server.url}")
                print("Native window unavailable; opened a browser app window instead.")
                print("Press Ctrl+C to quit.")
                try:
                    threading.Event().wait()
                except KeyboardInterrupt:
                    pass
            elif webbrowser.open(server.url):
                opened = True
                print(f"{APP_NAME} is running at {server.url}. Press Ctrl+C to quit.")
                try:
                    threading.Event().wait()
                except KeyboardInterrupt:
                    pass

        if not opened:
            raise StartupError(
                "No window could be opened.",
                "This needs either the Microsoft Edge WebView2 runtime (normally present on "
                f"Windows 10 and 11) or any browser. The interface is still reachable at "
                f"{server.url} while this window is open.",
            )
        return 0

    except StartupError as exc:
        show_error(str(exc.args[0]), exc.args[1] if len(exc.args) > 1 else "")
        return 1
    except Exception as exc:  # never die silently with no window and no console
        show_error(
            "An unexpected error stopped the application from starting.",
            f"{type(exc).__name__}: {exc}\n\n{traceback.format_exc(limit=4)}",
        )
        return 1
    finally:
        if server is not None:
            server.stop()
        try:
            from . import pcstate

            pcstate.on_app_exit()
        except Exception:
            pass
        try:
            # Quit closes the programs the app started (FACEIT waits for
            # the game; the pc-guard watcher closes it afterwards).
            from . import launched

            launched.close_all()
        except Exception:
            pass
        instance.release()


def describe_environment() -> dict:
    """Facts the UI and the CLI both want to show about where things live."""
    return {
        "app_name": APP_NAME,
        "version": __version__,
        "frozen": is_frozen(),
        "app_dir": str(app_dir()),
        "data_dir": str(user_data_dir()),
        "storage": storage_kind(),
    }
