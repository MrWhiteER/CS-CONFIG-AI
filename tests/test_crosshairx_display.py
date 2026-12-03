"""Crosshair X display mode and screen, written into its own settings file."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cs2cfg import crosshairx

SCREENS = [
    {"id": r"\\.\DISPLAY1", "number": 1, "primary": True, "width": 2560, "height": 1440,
     "refresh": 240, "scale": 1.0, "bounds": {"x": 0, "y": 0, "width": 2560, "height": 1440}},
    {"id": r"\\.\DISPLAY2", "number": 2, "primary": False, "width": 1920, "height": 1080,
     "refresh": 144, "scale": 1.25, "bounds": {"x": 2048, "y": 0, "width": 1536, "height": 864}},
]


class DisplayTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        folder = Path(self.tmp.name) / "CrosshairX"
        folder.mkdir()
        self.file = folder / crosshairx.PREFS_NAME
        self.file.write_text(json.dumps({"selectedDisplayMode": 0, "last_target": 1133551107,
                                         "last_target_fingerprint": None, "keep": "me"}))
        self.env = mock.patch.dict(os.environ, {"APPDATA": self.tmp.name})
        self.env.start()
        self.scr = mock.patch.object(crosshairx, "screens", return_value=SCREENS)
        self.scr.start()

    def tearDown(self):
        self.scr.stop()
        self.env.stop()
        self.tmp.cleanup()

    def saved(self):
        return json.loads(self.file.read_text(encoding="utf-8"))

    def test_summary_reads_mode_and_defaults_to_main_screen(self):
        d = crosshairx.display_summary()
        self.assertTrue(d["known"])
        self.assertEqual(d["mode"], "overlay")
        self.assertEqual(d["screen"], r"\\.\DISPLAY1")

    def test_missing_file_is_unknown(self):
        self.file.unlink()
        self.assertFalse(crosshairx.display_summary()["known"])
        self.assertFalse(crosshairx.apply_display(mode="gamebar")["ok"])

    def test_set_mode_keeps_everything_else(self):
        with mock.patch.object(crosshairx, "_running_now", return_value=False):
            r = crosshairx.apply_display(mode="gamebar")
        self.assertTrue(r["ok"])
        self.assertEqual(self.saved()["selectedDisplayMode"], 1)
        self.assertEqual(self.saved()["keep"], "me")
        self.assertEqual(crosshairx.display_summary()["mode"], "gamebar")

    def test_set_screen_writes_fingerprint(self):
        with mock.patch.object(crosshairx, "_running_now", return_value=False):
            self.assertTrue(crosshairx.apply_display(screen=r"\\.\DISPLAY2")["ok"])
        s = self.saved()
        self.assertEqual(s["last_target"], crosshairx.NO_MATCH_ID)
        self.assertEqual(s["last_target_fingerprint"],
                         {"bounds": SCREENS[1]["bounds"], "scaleFactor": 1.25})
        self.assertEqual(crosshairx.display_summary()["screen"], r"\\.\DISPLAY2")

    def test_bad_input_changes_nothing(self):
        before = self.file.read_text()
        self.assertFalse(crosshairx.apply_display(mode="nope")["ok"])
        self.assertFalse(crosshairx.apply_display(screen="gone")["ok"])
        self.assertEqual(self.file.read_text(), before)

    def test_running_is_closed_then_started_again(self):
        with mock.patch.object(crosshairx, "_running_now", return_value=True), \
             mock.patch.object(crosshairx, "stop", return_value=True) as stop, \
             mock.patch.object(crosshairx, "start", return_value={"ok": True}) as start:
            r = crosshairx.apply_display(mode="gamebar")
        stop.assert_called_once()
        start.assert_called_once()
        self.assertTrue(r["restarted"])

    def test_not_closing_means_no_write(self):
        before = self.file.read_text()
        with mock.patch.object(crosshairx, "_running_now", return_value=True), \
             mock.patch.object(crosshairx, "stop", return_value=False):
            self.assertFalse(crosshairx.apply_display(mode="gamebar")["ok"])
        self.assertEqual(self.file.read_text(), before)


if __name__ == "__main__":
    unittest.main()
