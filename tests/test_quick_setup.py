"""Simple mode's one-button setup: picture, NVIDIA and aim fix in one call."""
import unittest
from unittest import mock

from cs2cfg import webui


def _run(apply_reply, aim_reply, fix_reply=None, intent="balanced"):
    fix = mock.Mock(return_value=fix_reply or {"ok": True})
    with mock.patch.object(webui, "_apply", return_value=apply_reply) as ap, \
         mock.patch.object(webui, "_aim_match", return_value=aim_reply), \
         mock.patch.object(webui, "_aim_match_apply", fix), \
         mock.patch.object(webui.steam, "cs2_running", return_value=False):
        out = webui._quick_setup(mock.Mock(), {"intent": intent})
    return out, ap, fix


class QuickSetup(unittest.TestCase):
    def test_all_three_parts_and_stretched_aim_fixed(self):
        out, ap, fix = _run(
            {"ok": True, "steps": [{"ok": True, "what": "cs2_video.txt"}], "nvidia": {"ok": True}},
            {"suggest": {"matched": False}})
        self.assertTrue(out["ok"], out)
        self.assertEqual([p["part"] for p in out["parts"]], ["picture", "nvidia", "aim"])
        self.assertEqual(ap.call_args[0][1]["intent"], "balanced")
        fix.assert_called_once()
        self.assertEqual(fix.call_args[0][1], {"choice": "keep_side"})

    def test_matched_aim_and_no_nvidia_are_skipped_not_failed(self):
        out, _, fix = _run({"ok": True, "steps": [], "nvidia": None},
                           {"suggest": {"matched": True}})
        self.assertTrue(out["ok"])
        fix.assert_not_called()
        self.assertTrue(all(p.get("skipped") for p in out["parts"][1:]))

    def test_one_failure_does_not_stop_the_rest(self):
        out, _, fix = _run(
            {"ok": True, "steps": [{"ok": False, "what": "cs2_video.txt", "detail": "x"}],
             "nvidia": {"ok": True}},
            {"suggest": {"matched": False}})
        self.assertFalse(out["ok"])
        self.assertFalse(out["parts"][0]["ok"])
        self.assertTrue(out["parts"][2]["ok"])
        fix.assert_called_once()

    def test_bad_intent_refused(self):
        out = webui._quick_setup(mock.Mock(), {"intent": "ultra"})
        self.assertFalse(out["ok"])

    def test_registered(self):
        self.assertIn(webui._quick_setup, webui._CONFIG_WRITERS)


class Prefs(unittest.TestCase):
    def test_ui_mode_and_sounds_are_kept(self):
        saved = {}
        with mock.patch("cs2cfg.cli.load_prefs", return_value={}), \
             mock.patch("cs2cfg.cli.save_prefs", side_effect=saved.update), \
             mock.patch.object(webui, "_active_account", return_value=None):
            out = webui._save_prefs(mock.Mock(), {"ui_mode": "simple", "ui_sounds": False,
                                                  "ui_sound_volume": 40})
        self.assertEqual(out["saved"].get("ui_mode"), "simple")
        self.assertEqual(out["saved"].get("ui_sound_volume"), 40)


if __name__ == "__main__":
    unittest.main()
