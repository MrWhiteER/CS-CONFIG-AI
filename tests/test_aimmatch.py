import unittest
from types import SimpleNamespace

from cs2cfg import aimmatch


class StretchMath(unittest.TestCase):
    def test_four_three_on_wide_screen(self):
        g = aimmatch.suggest(native=(1920, 1080), game=(1280, 960), fills=True)
        self.assertAlmostEqual(g["stretch"], 4 / 3, places=4)
        self.assertFalse(g["matched"])
        self.assertAlmostEqual(g["keep_up"]["m_yaw"], 0.0165, places=6)
        self.assertAlmostEqual(g["keep_side"]["m_pitch"], 0.029333, places=6)
        self.assertEqual(g["keep_side"]["m_yaw"], 0.022)

    def test_black_bars_and_native_need_nothing(self):
        self.assertTrue(aimmatch.suggest(native=(1920, 1080), game=(1280, 960), fills=False)["matched"])
        self.assertTrue(aimmatch.suggest(native=(2560, 1440), game=(2560, 1440), fills=True)["matched"])

    def test_custom_1500x1440_on_1440p(self):
        g = aimmatch.suggest(native=(2560, 1440), game=(1500, 1440), fills=True)
        s = (2560 / 1440) / (1500 / 1440)
        self.assertAlmostEqual(g["keep_up"]["m_yaw"], round(0.022 / s, 6))
        # After the fix both axes move the same on screen.
        fixed = aimmatch.suggest(native=(2560, 1440), game=(1500, 1440), fills=True,
                                 yaw=g["keep_side"]["m_yaw"], pitch=g["keep_side"]["m_pitch"])
        self.assertTrue(fixed["matched"])

    def test_inverted_mouse_and_y_scale(self):
        g = aimmatch.suggest(native=(1920, 1080), game=(1280, 960), fills=True, pitch=-0.022)
        self.assertLess(g["keep_side"]["m_pitch"], 0)
        g = aimmatch.suggest(native=(1920, 1080), game=(1280, 960), fills=True, y_scale=2.0)
        self.assertAlmostEqual(g["keep_side"]["m_pitch"], round(0.022 * 4 / 3 / 2, 6))

    def test_cm_per_turn(self):
        g = aimmatch.suggest(native=(1920, 1080), game=(1920, 1080), fills=True, sens=1.0, dpi=800)
        self.assertAlmostEqual(g["now"]["side"], round(360 / (800 * 0.022) * 2.54, 1))

    def test_values_config_beats_game_file(self):
        scan = SimpleNamespace(effective_setting=lambda n: SimpleNamespace(value='"0.0165"', file="a.cfg")
                               if n == "m_yaw" else None)
        out = aimmatch.mouse_values(scan, {"m_yaw": "0.03", "sensitivity": "0.9"})
        self.assertEqual(out["m_yaw"], {"value": 0.0165, "from": "config", "file": "a.cfg"})
        self.assertEqual(out["sensitivity"]["value"], 0.9)
        self.assertEqual(out["m_pitch"]["from"], "default")


class ApplyWritesConfig(unittest.TestCase):
    def setUp(self):
        import shutil, tempfile
        from pathlib import Path
        from unittest import mock
        from cs2cfg import cfgscan, webui
        import sys, os
        sys.path.insert(0, os.path.dirname(__file__))
        from sandbox import redirect_backups
        redirect_backups(self)
        self.root = Path(tempfile.mkdtemp(prefix="cs2cfg-aim-"))
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        (self.root / "autoexec.cfg").write_text('sensitivity "1.0"\nm_yaw "0.022"\n', encoding="utf-8")
        self.state = mock.Mock()
        self.state.cfg_scan = cfgscan.scan(self.root, cfg_root=self.root)
        self.state.user_for.return_value = SimpleNamespace(video_cfg=self.root / "none" / "cs2_video.txt")
        self.webui, self.mock = webui, mock

    def test_apply_keep_up_writes_values(self):
        mock = self.mock
        screen = {"running": False, "native": [1920, 1080], "game": [1280, 960],
                  "game_from": "video", "fills": True, "fills_from": "nvidia"}
        with mock.patch.object(aimmatch, "screen_state", return_value=screen), \
             mock.patch.object(self.webui.steam, "cs2_running", return_value=False), \
             mock.patch.object(self.webui, "_active_account", return_value=None), \
             mock.patch.object(self.webui.steam, "read_video_cfg", return_value={}), \
             mock.patch.object(aimmatch, "read_convars", return_value={}):
            self.state.mouse.status.return_value = {"mice": [{"dpi": 800}]}
            r = self.webui._aim_match_apply(self.state, {"choice": "keep_up"})
        self.assertTrue(r["ok"], r)
        text = (self.root / "autoexec.cfg").read_text(encoding="utf-8")
        self.assertIn('m_yaw "0.0165"', text)
        self.assertIn("m_pitch 0.022", text.replace('"', ""))
        self.assertTrue(r["suggest"]["matched"])
        self.assertEqual(r["dpi"], 800)
        self.assertIn(self.webui._aim_match_apply, self.webui._CONFIG_WRITERS)


if __name__ == "__main__":
    unittest.main()
