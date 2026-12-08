import os
import tempfile
import time
import unittest
from pathlib import Path

from cs2cfg import cfgscan


class GameMenuValues(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def _scan(self, text):
        (self.root / "autoexec.cfg").write_text(text, encoding="utf-8")
        old = time.time() - 600
        os.utime(self.root / "autoexec.cfg", (old, old))
        return cfgscan.scan(self.root)

    def test_menu_value_shown_when_no_config_sets_it(self):
        result = self._scan("echo hi\n")
        views, _ = cfgscan.settings_view(result, {}, {"r_fullscreen_gamma": "1.7"})
        view = next(v for v in views if v.name == "r_fullscreen_gamma")
        self.assertEqual(view.value, "1.7")
        self.assertFalse(view.unset)

    def test_newer_menu_change_is_picked_up(self):
        result = self._scan('r_fullscreen_gamma "2.2"\n')
        found = cfgscan.game_overrides(result, {"r_fullscreen_gamma": "1.7"}, time.time())
        self.assertEqual([(n, v) for n, v, _ in found], [("r_fullscreen_gamma", "1.7")])

    def test_same_or_older_left_alone(self):
        result = self._scan('r_fullscreen_gamma "2.2"\n')
        self.assertEqual(cfgscan.game_overrides(result, {"r_fullscreen_gamma": "2.200000"}, time.time()), [])
        self.assertEqual(cfgscan.game_overrides(result, {"r_fullscreen_gamma": "1.7"}, 0), [])

    def test_bound_setting_left_alone(self):
        result = self._scan('r_fullscreen_gamma "2.2"\nbind F5 "r_fullscreen_gamma 1.6"\n')
        self.assertEqual(cfgscan.game_overrides(result, {"r_fullscreen_gamma": "1.7"}, time.time()), [])


if __name__ == "__main__":
    unittest.main()
