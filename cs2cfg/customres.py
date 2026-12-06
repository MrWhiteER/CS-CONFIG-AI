"""Create a CS2-only resolution in the NVIDIA driver, with no Control Panel.

A stretched resolution such as 1500x1440 is not a mode Windows offers on a
1440p panel, so the launcher's switch to it used to fail with "create the mode
with Custom Resolution Utility". This adds it the way NVIDIA Control Panel's
"Customize > Create Custom Resolution" does, through the driver's own public
calls (``NvAPI_DISP_GetTiming`` / ``TryCustomDisplay`` / ``SaveCustomDisplay``,
documented in NVIDIA's open ``nvapi.h``):

1. ask the driver for a standard timing for the size and refresh (CVT reduced
   blanking first, the driver's automatic choice second);
2. try it on the main screen, which switches the screen to it once;
3. save it, so it stays in the driver's mode list from then on;
4. put the desktop straight back to what it was, in the registry too, so the
   new mode is only ever used while CS2 runs (the launcher does that part).

Only the NVIDIA path exists. Without nvapi64.dll it says so and the caller
carries on as before.
"""

from __future__ import annotations

import ctypes
from typing import Dict, List, Optional, Tuple

# Ids from NVIDIA's nvapi_interface.h.
_FN = {
    "Initialize": 0x0150E828,
    "Unload": 0xD22BDD7E,
    "GetErrorMessage": 0x6C2D048C,
    "DISP_GetGDIPrimaryDisplayId": 0x1E9D8A31,
    "DISP_GetTiming": 0x175167E9,
    "DISP_EnumCustomDisplay": 0xA2072D59,
    "DISP_TryCustomDisplay": 0x1F7DB630,
    "DISP_SaveCustomDisplay": 0x49882876,
    "DISP_RevertCustomDisplayTrial": 0xCBBD40F0,
}

NVAPI_END_ENUMERATION = -7

# NV_TIMING_OVERRIDE
TIMING_AUTO = 1
TIMING_CVT_RB = 6


class CustomResError(RuntimeError):
    """The custom resolution could not be read or made."""


class _TimingExt(ctypes.Structure):
    _fields_ = [
        ("flag", ctypes.c_uint32),
        ("rr", ctypes.c_uint16),
        ("rrx1k", ctypes.c_uint32),
        ("aspect", ctypes.c_uint32),
        ("rep", ctypes.c_uint16),
        ("status", ctypes.c_uint32),
        ("name", ctypes.c_char * 40),
    ]


class _Timing(ctypes.Structure):
    _fields_ = [
        ("HVisible", ctypes.c_uint16),
        ("HBorder", ctypes.c_uint16),
        ("HFrontPorch", ctypes.c_uint16),
        ("HSyncWidth", ctypes.c_uint16),
        ("HTotal", ctypes.c_uint16),
        ("HSyncPol", ctypes.c_uint8),
        ("VVisible", ctypes.c_uint16),
        ("VBorder", ctypes.c_uint16),
        ("VFrontPorch", ctypes.c_uint16),
        ("VSyncWidth", ctypes.c_uint16),
        ("VTotal", ctypes.c_uint16),
        ("VSyncPol", ctypes.c_uint8),
        ("interlaced", ctypes.c_uint16),
        ("pclk", ctypes.c_uint32),
        ("etc", _TimingExt),
    ]


class _TimingInput(ctypes.Structure):
    _fields_ = [
        ("version", ctypes.c_uint32),
        ("width", ctypes.c_uint32),
        ("height", ctypes.c_uint32),
        ("rr", ctypes.c_float),
        # NV_TIMING_FLAG: three 32-bit units under MSVC (bits, union, scaling).
        ("flag_bits", ctypes.c_uint32),
        ("flag_union", ctypes.c_uint32),
        ("flag_scaling", ctypes.c_uint32),
        ("type", ctypes.c_int32),
    ]


class _Viewport(ctypes.Structure):
    _fields_ = [("x", ctypes.c_float), ("y", ctypes.c_float),
                ("w", ctypes.c_float), ("h", ctypes.c_float)]


class _CustomDisplay(ctypes.Structure):
    _fields_ = [
        ("version", ctypes.c_uint32),
        ("width", ctypes.c_uint32),
        ("height", ctypes.c_uint32),
        ("depth", ctypes.c_uint32),
        ("colorFormat", ctypes.c_int32),
        ("srcPartition", _Viewport),
        ("xRatio", ctypes.c_float),
        ("yRatio", ctypes.c_float),
        ("timing", _Timing),
        ("hwModeSetOnly", ctypes.c_uint32),
    ]


def _ver(struct, revision: int = 1) -> int:
    return ctypes.sizeof(struct) | (revision << 16)


class _NvApi:
    def __init__(self) -> None:
        try:
            self._dll = ctypes.WinDLL("nvapi64.dll")
        except (OSError, AttributeError) as exc:
            raise CustomResError("no NVIDIA driver on this PC") from exc
        self._dll.nvapi_QueryInterface.restype = ctypes.c_void_p
        self._dll.nvapi_QueryInterface.argtypes = [ctypes.c_uint32]

    def fn(self, name: str, *argtypes):
        address = self._dll.nvapi_QueryInterface(_FN[name])
        if not address:
            raise CustomResError(f"this NVIDIA driver does not offer {name}")
        return ctypes.CFUNCTYPE(ctypes.c_int32, *argtypes)(address)

    def explain(self, code: int) -> str:
        buf = ctypes.create_string_buffer(64)
        try:
            self.fn("GetErrorMessage", ctypes.c_int32, ctypes.c_char_p)(code, buf)
        except CustomResError:
            return str(code)
        return buf.value.decode(errors="replace") or str(code)

    def check(self, code: int, what: str) -> None:
        if code != 0:
            raise CustomResError(f"{what}: {self.explain(code)}")

    def __enter__(self) -> "_NvApi":
        self.check(self.fn("Initialize")(), "starting the NVIDIA driver interface")
        return self

    def __exit__(self, *_exc) -> None:
        try:
            self.fn("Unload")()
        except CustomResError:
            pass

    def primary_id(self) -> int:
        out = ctypes.c_uint32(0)
        self.check(self.fn("DISP_GetGDIPrimaryDisplayId", ctypes.POINTER(ctypes.c_uint32))(
            ctypes.byref(out)), "finding the main screen")
        return out.value

    def custom_modes(self, display_id: int) -> List[Tuple[int, int, int]]:
        enum = self.fn("DISP_EnumCustomDisplay", ctypes.c_uint32, ctypes.c_uint32,
                       ctypes.POINTER(_CustomDisplay))
        found: List[Tuple[int, int, int]] = []
        for index in range(64):
            cd = _CustomDisplay()
            cd.version = _ver(_CustomDisplay)
            code = enum(display_id, index, ctypes.byref(cd))
            if code == NVAPI_END_ENUMERATION:
                break
            if code != 0:
                if not found and index == 0:
                    # Some drivers answer "not found" rather than "end" for an
                    # empty list; an empty list is all that means.
                    break
                break
            found.append((cd.width, cd.height, round(cd.timing.etc.rrx1k / 1000)
                          or cd.timing.etc.rr))
        return found

    def timing(self, display_id: int, width: int, height: int, refresh: int) -> _Timing:
        get = self.fn("DISP_GetTiming", ctypes.c_uint32, ctypes.POINTER(_TimingInput),
                      ctypes.POINTER(_Timing))
        last = ""
        for kind in (TIMING_CVT_RB, TIMING_AUTO):
            ti = _TimingInput()
            ti.version = _ver(_TimingInput)
            ti.width, ti.height, ti.rr, ti.type = width, height, float(refresh), kind
            out = _Timing()
            code = get(display_id, ctypes.byref(ti), ctypes.byref(out))
            if code == 0 and out.HVisible:
                return out
            last = self.explain(code)
        raise CustomResError(f"the driver could not work out a timing for "
                             f"{width}x{height} at {refresh} Hz ({last})")

    def try_and_save(self, display_id: int, width: int, height: int, timing: _Timing) -> None:
        ids = (ctypes.c_uint32 * 1)(display_id)
        cd = _CustomDisplay()
        cd.version = _ver(_CustomDisplay)
        cd.width, cd.height, cd.depth = width, height, 32
        cd.srcPartition = _Viewport(0.0, 0.0, 1.0, 1.0)
        cd.xRatio = cd.yRatio = 1.0
        cd.timing = timing
        try_ = self.fn("DISP_TryCustomDisplay", ctypes.POINTER(ctypes.c_uint32),
                       ctypes.c_uint32, ctypes.POINTER(_CustomDisplay))
        code = try_(ids, 1, ctypes.byref(cd))
        if code != 0:
            self._revert(ids)
            raise CustomResError(f"the screen did not accept {width}x{height}: "
                                 f"{self.explain(code)}")
        save = self.fn("DISP_SaveCustomDisplay", ctypes.POINTER(ctypes.c_uint32),
                       ctypes.c_uint32, ctypes.c_uint32, ctypes.c_uint32)
        code = save(ids, 1, 1, 1)
        if code != 0:
            self._revert(ids)
            raise CustomResError(f"could not keep {width}x{height}: {self.explain(code)}")

    def _revert(self, ids) -> None:
        try:
            self.fn("DISP_RevertCustomDisplayTrial", ctypes.POINTER(ctypes.c_uint32),
                    ctypes.c_uint32)(ids, 1)
        except CustomResError:
            pass


def _windows_has(width: int, height: int, refresh: int) -> bool:
    from . import window

    try:
        window.set_mode(width, height, refresh, test_only=True)
        return True
    except window.WindowError:
        return False


def can_make() -> bool:
    """True when the NVIDIA driver is here to add a mode."""
    try:
        with _NvApi() as nv:
            nv.primary_id()
        return True
    except CustomResError:
        return False


def status(width: int, height: int, refresh: int = 0) -> Dict[str, object]:
    """Read-only: is the mode there, and could it be made here."""
    out: Dict[str, object] = {"width": width, "height": height, "refresh": refresh,
                              "available": _windows_has(width, height, refresh)}
    try:
        with _NvApi() as nv:
            display_id = nv.primary_id()
            out["nvidia"] = True
            out["custom"] = [f"{w}x{h}@{r}" for w, h, r in nv.custom_modes(display_id)]
    except CustomResError as exc:
        out["nvidia"] = False
        out["error"] = str(exc)
    return out


def ensure(width: int, height: int, refresh: int = 0) -> Dict[str, object]:
    """Make sure Windows can switch to ``width`` x ``height``.

    Returns ``{"ok": True, "created": False}`` when the mode is already there,
    ``{"ok": True, "created": True}`` after adding it, and ``{"ok": False,
    "error": ...}`` otherwise. The desktop is put back to its current mode, in
    the registry as well, before this returns.
    """
    from . import window

    if _windows_has(width, height, refresh):
        return {"ok": True, "created": False}

    before = window.current_mode()
    rate = refresh or before[2]
    try:
        with _NvApi() as nv:
            display_id = nv.primary_id()
            timing = nv.timing(display_id, width, height, rate)
            nv.try_and_save(display_id, width, height, timing)
    except CustomResError as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        # The trial switches the screen. Whatever happened, the everyday
        # desktop goes back, in the registry too, so a later "restore" can
        # only ever land on it.
        try:
            if window.current_mode() != before:
                window.set_mode(before[0], before[1], before[2], persist=True)
        except window.WindowError:
            pass

    if not _windows_has(width, height, rate):
        return {"ok": False, "error": f"{width}x{height} was saved in the NVIDIA driver "
                                      f"but Windows does not offer it yet"}
    return {"ok": True, "created": True, "refresh": rate}
