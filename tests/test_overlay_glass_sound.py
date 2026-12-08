"""Panel glass choice and keeping CS2's sound on while the panel is open."""
import tempfile
import unittest
from pathlib import Path

from cs2cfg.overlay import gamesound, glass

CONVARS = '"config"\n{\n\t"convars"\n\t{\n\t\t"volume"\t\t"0.5"\n\t}\n}\n'


class Glass(unittest.TestCase):
    def test_plan_follows_windows_build(self):
        self.assertEqual(glass.plan(True, 26100), "acrylic")
        self.assertEqual(glass.plan(True, 19045), "accent")
        self.assertEqual(glass.plan(False, 26100), "clear")

    def test_apply_ignores_missing_window(self):
        self.assertEqual(glass.apply(None), "")
        self.assertEqual(glass.apply(True), "")


class GameSound(unittest.TestCase):
    def test_adds_line_when_missing(self):
        text = gamesound.updated(CONVARS)
        self.assertIn('"snd_mute_losefocus"\t\t"0"', text)
        self.assertIn('"volume"', text)
        self.assertIsNone(gamesound.updated(text))

    def test_turns_mute_off(self):
        text = CONVARS.replace('"volume"', '"snd_mute_losefocus"\t\t"1"\n\t\t"volume"')
        self.assertIn('"snd_mute_losefocus"\t\t"0"', gamesound.updated(text))

    def test_waits_while_game_runs(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "cs2_user_convars_0_slot0.vcfg"
            path.write_text(CONVARS)
            self.assertEqual(gamesound.keep_on(path, game_running=True), "later")
            self.assertNotIn("snd_mute", path.read_text())
            self.assertEqual(gamesound.keep_on(path, game_running=False), "set")
            self.assertEqual(gamesound.keep_on(path, game_running=False), "on")
            self.assertEqual(gamesound.keep_on(Path(folder) / "none", game_running=False), "missing")


if __name__ == "__main__":
    unittest.main()
