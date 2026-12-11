"""The app knows when it runs on another PC (Edy, Dec 2026)."""

from __future__ import annotations

import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cs2cfg import thispc  # noqa: E402
from cs2cfg.displays import Display, Mode  # noqa: E402


def work_screens():
    main = Display("\\\\.\\DISPLAY1", "Work main", True, Mode(1920, 1080, 60),
                   {(1920, 1080): [60, 50], (1280, 720): [60]})
    side = Display("\\\\.\\DISPLAY2", "Work side", False, Mode(2560, 1440, 160),
                   {(2560, 1440): [160, 144, 60], (1920, 1080): [160, 60]})
    return thispc.screens([main, side])


class ThisPC(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="cs2cfg-thispc-"))
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        patch = mock.patch.object(thispc, "_data_dir", return_value=self.dir)
        patch.start()
        self.addCleanup(patch.stop)
        self.prefs = {"nvidia_manual": {"x": 1}, "ui": {"theme": "ember"}}

    def run_check(self, ident, found=None):
        return thispc.check(found if found is not None else work_screens(),
                            load_prefs=lambda: json.loads(json.dumps(self.prefs)),
                            save_prefs=lambda p: setattr(self, "prefs", p), ident=ident)

    def test_screens_report_max_hz_and_main(self):
        found = work_screens()
        self.assertEqual(found[0]["max_refresh"], 60)
        self.assertTrue(found[0]["primary"])
        self.assertEqual(found[1]["max_refresh"], 160)
        self.assertEqual(found[1]["native"], [2560, 1440])
        self.assertEqual(thispc.best_screen(found)["device"], "\\\\.\\DISPLAY2")

    def test_first_run_keeps_everything(self):
        (self.dir / "pc-originals.json").write_text("{}", encoding="utf-8")
        first = self.run_check("home")
        self.assertEqual(first["state"], "first")
        self.assertIn("Pick the CS2 screen", thispc.summary(first)["text"])
        self.assertTrue((self.dir / "pc-originals.json").exists())
        self.assertEqual(self.run_check("home")["state"], "same")

    def test_another_pc_sets_the_old_records_aside(self):
        self.run_check("home")
        (self.dir / "pc-originals.json").write_text('{"parts": {"refresh": 240}}', encoding="utf-8")
        (self.dir / "desktop_mode.json").write_text("{}", encoding="utf-8")
        result = self.run_check("work")
        self.assertEqual(result["state"], "new_pc")
        self.assertFalse((self.dir / "pc-originals.json").exists())
        self.assertFalse((self.dir / "desktop_mode.json").exists())
        self.assertEqual(len(list(self.dir.glob("pc-originals.other-pc-*.json"))), 1)
        self.assertNotIn("nvidia_manual", self.prefs)
        self.assertEqual(self.prefs["ui"]["theme"], "ember")
        self.assertIn("New PC", thispc.summary(result)["text"])
        self.assertEqual(self.run_check("work")["state"], "same")

    def test_old_data_folder_from_a_bigger_screen_counts_as_another_pc(self):
        (self.dir / "pc-originals.json").write_text(json.dumps(
            {"first_run": {"refresh": {"\\\\.\\DISPLAY1": [2560, 1440, 240]}}}), encoding="utf-8")
        self.assertEqual(self.run_check("work")["state"], "new_pc")

    def test_unplugged_screen_on_same_pc_is_not_a_new_pc(self):
        (self.dir / "pc-originals.json").write_text(json.dumps(
            {"first_run": {"refresh": {"\\\\.\\DISPLAY1": [1920, 1080, 60],
                                       "\\\\.\\DISPLAY3": [2560, 1440, 240]}}}), encoding="utf-8")
        self.assertEqual(self.run_check("work")["state"], "first")

    def test_screen_change_is_noticed(self):
        self.run_check("work")
        self.assertEqual(self.run_check("work", work_screens()[:1])["state"], "screens")


    def test_player_picks_the_game_screen_per_pc(self):
        main = Display("\\\\.\\DISPLAY1", "Work main", True, Mode(1920, 1080, 60),
                       {(1920, 1080): [60]})
        side = Display("\\\\.\\DISPLAY2", "Work side", False, Mode(2560, 1440, 160),
                       {(2560, 1440): [160]})
        with mock.patch("cs2cfg.displays.list_displays", return_value=[main, side]):
            self.run_check("work")
            self.assertIsNone(thispc.game_device())
            thispc.set_game_screen(side.device)
            self.assertEqual(thispc.game_device(), side.device)
            self.assertEqual(self.run_check("work")["state"], "same")
            picked = [x for x in thispc.summary()["screens"] if x["picked"]]
            self.assertEqual(picked[0]["hz"], 160)
            with self.assertRaises(ValueError):
                thispc.set_game_screen("\\\\.\\DISPLAY9")
            thispc.set_game_screen("")
            self.assertIsNone(thispc.game_device())
        # Unplugged: back to the main screen.
        with mock.patch("cs2cfg.displays.list_displays", return_value=[main]):
            self.assertIsNone(thispc.game_device())

    def test_pick_does_not_follow_to_another_pc(self):
        with mock.patch("cs2cfg.displays.list_displays", return_value=[]):
            self.run_check("work")
            record = thispc.load()
            record["game_screen"] = "\\\\.\\DISPLAY2"
            thispc._save(record)
            self.run_check("home")
            self.assertEqual(thispc.game_screen_choice(), "")


if __name__ == "__main__":
    unittest.main()
