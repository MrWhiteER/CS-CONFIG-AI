"""See-through glass for the overlay panel window.

pywebview's ``transparent=True`` only clears the web view's own background; the
WinForms window under it still paints a solid colour, so the game never showed
through. Here the window itself is made see-through with Windows' own
compositor (DWM), the way Tauri and other WebView2 apps do it:

* blur-behind with an empty region turns on per-pixel alpha, so whatever the
  page leaves transparent shows the game behind;
* optionally a frosted backdrop (Windows 11 acrylic, or the older accent
  blur on Windows 10) softens the game behind the panel.

Only our own window is touched. Nothing reads from or draws into CS2.
"""

from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes as w

DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_WINDOW_CORNER_PREFERENCE = 33
DWMWA_SYSTEMBACKDROP_TYPE = 38
DWMSBT_NONE, DWMSBT_TRANSIENTWINDOW = 1, 3
WCA_ACCENT_POLICY = 19
ACCENT_DISABLED, ACCENT_ENABLE_ACRYLICBLURBEHIND = 0, 4
# ABGR tint for the Windows 10 acrylic: a little dark violet, mostly clear.
ACRYLIC_TINT = 0x30120812
# First Windows 11 build with a documented system backdrop attribute.
BACKDROP_BUILD = 22523


class _BlurBehind(ctypes.Structure):
    _fields_ = [("flags", w.DWORD), ("enable", w.BOOL),
                ("region", w.HANDLE), ("maximized", w.BOOL)]


class _Margins(ctypes.Structure):
    _fields_ = [("left", ctypes.c_int), ("right", ctypes.c_int),
                ("top", ctypes.c_int), ("bottom", ctypes.c_int)]


class _Accent(ctypes.Structure):
    _fields_ = [("state", ctypes.c_int), ("flags", ctypes.c_int),
                ("color", ctypes.c_uint), ("animation", ctypes.c_int)]


class _CompositionData(ctypes.Structure):
    _fields_ = [("attribute", ctypes.c_int), ("data", ctypes.c_void_p),
                ("size", ctypes.c_size_t)]


def _build() -> int:
    try:
        return int(sys.getwindowsversion().build)
    except AttributeError:
        return 0


def plan(frosted: bool, build: int | None = None) -> str:
    """Which backdrop this Windows can give: 'acrylic', 'accent' or 'clear'."""
    if not frosted:
        return "clear"
    return "acrylic" if (build if build is not None else _build()) >= BACKDROP_BUILD else "accent"


def _attribute(dwm, hwnd, key, value):
    data = ctypes.c_int(value)
    return dwm.DwmSetWindowAttribute(w.HWND(hwnd), key, ctypes.byref(data), ctypes.sizeof(data))


def _accent(user, hwnd, state, color=0):
    accent = _Accent(state, 2 if state else 0, color, 0)
    data = _CompositionData(WCA_ACCENT_POLICY, ctypes.cast(ctypes.pointer(accent), ctypes.c_void_p),
                            ctypes.sizeof(accent))
    function = getattr(user, "SetWindowCompositionAttribute", None)
    if function is not None:
        function(w.HWND(hwnd), ctypes.byref(data))


def apply(hwnd, frosted: bool = True) -> str:
    """Make our panel window see-through. Returns the backdrop used, or ''."""
    if isinstance(hwnd, bool) or not isinstance(hwnd, int) or hwnd <= 0 or sys.platform != "win32":
        return ""
    try:
        dwm = ctypes.WinDLL("dwmapi")
        user = ctypes.WinDLL("user32")
        gdi = ctypes.WinDLL("gdi32")
        gdi.CreateRectRgn.restype = w.HANDLE
        region = gdi.CreateRectRgn(0, 0, -1, -1)
        blur = _BlurBehind(1 | 2, True, region, False)       # ENABLE | BLURREGION
        dwm.DwmEnableBlurBehindWindow(w.HWND(hwnd), ctypes.byref(blur))
        gdi.DeleteObject(region)
        _attribute(dwm, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, 1)
        _attribute(dwm, hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, 1)   # square: it covers the screen
        mode = plan(frosted)
        if mode == "acrylic":
            margins = _Margins(-1, -1, -1, -1)
            dwm.DwmExtendFrameIntoClientArea(w.HWND(hwnd), ctypes.byref(margins))
            _attribute(dwm, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW)
        elif mode == "accent":
            _accent(user, hwnd, ACCENT_ENABLE_ACRYLICBLURBEHIND, ACRYLIC_TINT)
        else:
            if _build() >= BACKDROP_BUILD:
                _attribute(dwm, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE)
            _accent(user, hwnd, ACCENT_DISABLED)
        return mode
    except (AttributeError, OSError, TypeError, ValueError, ctypes.ArgumentError):
        return ""


def configure_window(window, frosted: bool = True) -> str:
    """Apply glass to a pywebview window: black form background + DWM glass.

    Black is what DWM treats as fully clear once glass is on, so the form's
    own paint disappears and only the page's pixels remain.
    """
    try:
        native = window.native
        hwnd = native.Handle.ToInt64()
    except (AttributeError, OSError, TypeError, ValueError):
        return ""
    try:
        from System import Action  # type: ignore
        from System.Drawing import Color  # type: ignore

        def paint_black():
            native.BackColor = Color.Black
        if getattr(native, "InvokeRequired", False):
            native.Invoke(Action(paint_black))
        else:
            paint_black()
    except Exception:
        pass
    return apply(hwnd, frosted)
