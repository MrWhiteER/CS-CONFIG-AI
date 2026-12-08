import ctypes
import unittest
from unittest import mock

from cs2cfg import customres, launcher


class StructSizes(unittest.TestCase):
    """The sizes NVAPI stamps into each struct's version field (nvapi.h)."""

    def test_sizes_match_the_driver_abi(self):
        self.assertEqual(ctypes.sizeof(customres._Timing), 96)
        self.assertEqual(ctypes.sizeof(customres._TimingInput), 32)
        self.assertEqual(ctypes.sizeof(customres._CustomDisplay), 144)


class ResolutionLine(unittest.TestCase):
    def test_borderless_replaces_size_and_drops_fullscreen(self):
        line = launcher.resolution_line("-novid -w 1920 -h 1080 -fullscreen +fps_max 0",
                                        1500, 1440, "borderless")
        self.assertEqual(line, "-novid +fps_max 0 -w 1500 -h 1440")

    def test_fullscreen_drops_windowed_flags(self):
        line = launcher.resolution_line("-novid -width 1280 -sw -noborder", 1500, 1440,
                                        "fullscreen")
        self.assertEqual(line, "-novid -w 1500 -h 1440 -fullscreen")

    def test_empty(self):
        self.assertEqual(launcher.resolution_line("", 1500, 1440, "borderless"),
                         "-w 1500 -h 1440")


class MatchLaunchResolution(unittest.TestCase):
    def test_steam_closed_writes_the_file(self):
        with mock.patch.object(launcher.steam, "read_launch_options", return_value="-novid"), \
                mock.patch.object(launcher.steam, "steam_running", return_value=False), \
                mock.patch.object(launcher.steam, "write_launch_options") as write:
            extra = launcher.match_launch_resolution(object(), 1500, 1440, "borderless")
        self.assertEqual(extra, "")
        self.assertEqual(write.call_args[0][1], "-novid -w 1500 -h 1440")

    def test_steam_open_hands_it_to_this_launch(self):
        with mock.patch.object(launcher.steam, "read_launch_options", return_value=""), \
                mock.patch.object(launcher.steam, "steam_running", return_value=True), \
                mock.patch.object(launcher.steam, "write_launch_options") as write:
            extra = launcher.match_launch_resolution(object(), 1500, 1440, "borderless")
        self.assertEqual(extra, "-w 1500 -h 1440")
        write.assert_not_called()

    def test_already_set_does_nothing(self):
        with mock.patch.object(launcher.steam, "read_launch_options",
                               return_value="-w 1500 -h 1440"), \
                mock.patch.object(launcher.steam, "write_launch_options") as write:
            self.assertEqual(launcher.match_launch_resolution(object(), 1500, 1440,
                                                              "borderless"), "")
        write.assert_not_called()


class Ensure(unittest.TestCase):
    def test_existing_mode_is_left_alone(self):
        with mock.patch.object(customres, "_windows_has", return_value=True), \
                mock.patch.object(customres, "_NvApi") as nv:
            self.assertEqual(customres.ensure(1500, 1440), {"ok": True, "created": False})
        nv.assert_not_called()

    def test_failure_puts_the_screen_back(self):
        api = mock.MagicMock()
        api.__enter__.return_value.try_and_save.side_effect = customres.CustomResError("no")
        saved = object()
        with mock.patch.object(customres, "_windows_has", return_value=False), \
                mock.patch.object(customres, "_NvApi", return_value=api), \
                mock.patch.object(customres, "_snapshot", return_value=saved), \
                mock.patch.object(customres, "_put_back") as put_back:
            result = customres.ensure(1500, 1440, 240, "DISPLAY2")
        self.assertFalse(result["ok"])
        put_back.assert_called_once_with("DISPLAY2", saved)
        api.__enter__.return_value.display_id.assert_called_once_with("DISPLAY2")

    def test_silly_sizes_are_refused(self):
        with mock.patch.object(customres, "_NvApi") as nv:
            self.assertFalse(customres.ensure(100, 100)["ok"])
        nv.assert_not_called()


if __name__ == "__main__":
    unittest.main()
