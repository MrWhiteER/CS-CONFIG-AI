import os
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from cs2cfg import brightness, cfgscan

MACHINE = '"config"\n{\n\t"convars"\n\t{\n\t\t"r_fullscreen_gamma"\t\t"%s"\n\t\t"snd_mute_losefocus"\t\t"0"\n\t}\n}\n'


class BrightnessOffer(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.cfg = root / "cfg"
        self.cfg.mkdir()
        self.game = root / "userdata" / "730" / "local" / "cfg"
        self.game.mkdir(parents=True)
        self.data = root / "data"
        patch = mock.patch.object(brightness, "user_data_dir", return_value=self.data)
        patch.start()
        self.addCleanup(patch.stop)

    def tearDown(self):
        self.tmp.cleanup()

    # -- helpers -------------------------------------------------------------
    def _config(self, text, age=600):
        path = self.cfg / "autoexec.cfg"
        path.write_text(text, encoding="utf-8")
        old = time.time() - age
        os.utime(path, (old, old))
        return cfgscan.scan(self.cfg)

    def _game_saves(self, value, age=30, raw=None):
        path = self.game / brightness.MACHINE_FILE
        path.write_text(raw if raw is not None else MACHINE % value, encoding="utf-8")
        when = time.time() - age
        os.utime(path, (when, when))

    def _check(self, result, running, account="111"):
        return brightness.check(account, self.game, result, running)

    # -- tests ---------------------------------------------------------------
    def test_change_in_game_is_offered_with_percent(self):
        result = self._config('r_fullscreen_gamma "2.0"\n')
        self._game_saves("2.0", age=900)
        self.assertEqual(brightness.remember_launch("111", self.game, result)["state"], "quiet")
        self._game_saves("1.69")
        found = self._check(result, running=True)
        self.assertEqual(found["state"], "offer")
        self.assertEqual((found["from"], found["to"]), ("2.0", "1.69"))
        self.assertEqual((found["from_pct"], found["to_pct"]), (100, 110))
        self.assertEqual(found["file"], "autoexec.cfg")

    def test_partial_and_fresh_writes_are_ignored(self):
        result = self._config('r_fullscreen_gamma "2.5"\n')
        self._game_saves("", raw='"config"\n{\n\t"convars"\n\t{\n\t\t"r_fullscreen_gam')
        self.assertEqual(self._check(result, True)["state"], "settling")
        self._game_saves("1.69", age=0.2)
        self.assertEqual(self._check(result, True)["state"], "settling")

    def test_same_value_rewrite_is_not_a_change(self):
        result = self._config('r_fullscreen_gamma "2.500000"\n')
        self._game_saves("2.5")
        self.assertEqual(self._check(result, True)["state"], "quiet")
        self._game_saves("2.5", age=5)        # rewritten again mid-match
        self.assertEqual(self._check(result, True)["state"], "quiet")

    def test_decline_leaves_config_and_is_never_asked_again(self):
        result = self._config('r_fullscreen_gamma "2.5"\n')
        before = (self.cfg / "autoexec.cfg").read_bytes()
        self._game_saves("1.69")
        offer = self._check(result, True)
        brightness.decline("111", offer["key"])
        self.assertEqual(self._check(result, True)["state"], "declined")       # focus again
        self.assertEqual(self._check(result, False)["state"], "declined")      # after exit
        self.assertEqual((self.cfg / "autoexec.cfg").read_bytes(), before)
        self._game_saves("1.8")                                                 # a new change
        self.assertEqual(self._check(result, True)["state"], "offer")

    def test_accept_writes_config_and_settles(self):
        result = self._config('r_fullscreen_gamma "2.5"   // brightness\n')
        self._game_saves("1.69")
        offer = self._check(result, True)
        target, config, text = brightness.write(result, offer["to"])
        config.path.write_text(text, encoding="utf-8")
        brightness.accepted("111", offer["to"])
        self.assertIn('r_fullscreen_gamma "1.69"', (self.cfg / target).read_text())
        self.assertIn("// brightness", (self.cfg / target).read_text())
        result = cfgscan.scan(self.cfg)
        self.assertEqual(self._check(result, True)["state"], "quiet")
        self.assertEqual(self._check(result, False)["state"], "quiet")

    def test_focus_during_game_then_exit_offers_the_same_change_once(self):
        result = self._config('r_fullscreen_gamma "2.5"\n')
        self._game_saves("2.5", age=900)
        brightness.remember_launch("111", self.game, result)
        self._game_saves("1.69")
        during = self._check(result, True)
        after = self._check(result, False)
        self.assertEqual(during["key"], after["key"])

    def test_unset_config_uses_pre_launch_value_and_adds_a_line(self):
        result = self._config('sensitivity "1.2"\n')
        self._game_saves("2.2", age=900)
        brightness.remember_launch("111", self.game, result)
        self._game_saves("2.2", age=10)
        self.assertEqual(self._check(result, True)["state"], "quiet")
        self._game_saves("1.69")
        found = self._check(result, True)
        self.assertEqual(found["state"], "offer")
        self.assertTrue(found["adds_line"])
        _target, _config, text = brightness.write(result, "1.69")
        self.assertIn('r_fullscreen_gamma "1.69"', text)

    def test_accounts_are_kept_apart(self):
        result = self._config('sensitivity "1.2"\n')
        self._game_saves("2.2", age=900)
        brightness.remember_launch("111", self.game, result)
        self._game_saves("1.69")
        # Another account has no baseline yet: nothing to compare with.
        self.assertEqual(self._check(result, True, account="222")["state"], "quiet")
        self.assertEqual(self._check(result, True, account="111")["state"], "offer")

    def test_config_edited_after_the_game_saved_wins(self):
        self._game_saves("1.69", age=900)
        result = self._config('r_fullscreen_gamma "2.5"\n', age=10)
        self.assertEqual(self._check(result, False)["state"], "quiet")

    def test_brightness_on_a_key_is_left_alone(self):
        result = self._config('r_fullscreen_gamma "2.5"\nbind F5 "r_fullscreen_gamma 1.6"\n')
        self._game_saves("1.69")
        self.assertEqual(self._check(result, True)["state"], "scripted")


class FocusWatchTicks(unittest.TestCase):
    def test_left_and_back_fire_once_per_change(self):
        events, front = [], ["cs2.exe"]
        watch = brightness.FocusWatch(lambda: events.append("left"), lambda: events.append("back"),
                                      probe=lambda: front[0])
        watch.tick()                      # game comes to the front
        watch.tick()                      # still the game: nothing
        front[0] = "discord.exe"
        watch.tick(); watch.tick()        # alt-tabbed away: one "left"
        front[0] = "cs2.exe"
        watch.tick()
        self.assertEqual(events, ["back", "left", "back"])

    def test_answer_tells_the_desktop(self):
        seen = []
        brightness.add_listener(seen.append)
        self.addCleanup(brightness._LISTENERS.remove, seen.append)
        brightness.notify("answered")
        self.assertEqual(seen, ["answered"])


class AnswerEndpoint(unittest.TestCase):
    """The page's two buttons, through the web handlers."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.cfg = root / "cfg"
        self.cfg.mkdir()
        self.game = root / "game"
        self.game.mkdir()
        (self.cfg / "autoexec.cfg").write_text('r_fullscreen_gamma "2.5"\n', encoding="utf-8")
        old = time.time() - 600
        os.utime(self.cfg / "autoexec.cfg", (old, old))
        (self.game / brightness.MACHINE_FILE).write_text(MACHINE % "1.69", encoding="utf-8")
        old = time.time() - 30
        os.utime(self.game / brightness.MACHINE_FILE, (old, old))
        from cs2cfg import webui

        self.webui = webui
        self.state = SimpleNamespace(cfg_scan=cfgscan.scan(self.cfg))
        user = SimpleNamespace(account_id="111", video_cfg=self.game / "cs2_video.txt")
        for target, value in ((brightness, "user_data_dir"),):
            p = mock.patch.object(target, value, return_value=root / "data")
            p.start()
            self.addCleanup(p.stop)
        for patch in (mock.patch.object(webui, "_brightness_user", return_value=user),
                      mock.patch.object(webui.steam, "cs2_running_recent", return_value=False),
                      mock.patch.object(webui.backup, "BackupSession")):
            patch.start()
            self.addCleanup(patch.stop)

    def tearDown(self):
        self.tmp.cleanup()

    def test_no_then_nothing_written(self):
        offer = self.webui._brightness_check(self.state, {})
        self.assertEqual(offer["state"], "offer")
        self.assertEqual(self.webui._brightness_answer(self.state, {"save": False, "key": offer["key"]}),
                         {"saved": False})
        self.assertEqual((self.cfg / "autoexec.cfg").read_text(), 'r_fullscreen_gamma "2.5"\n')
        self.assertEqual(self.webui._brightness_check(self.state, {})["state"], "declined")

    def test_yes_saves_into_the_config(self):
        offer = self.webui._brightness_check(self.state, {})
        reply = self.webui._brightness_answer(self.state, {"save": True, "key": offer["key"]})
        self.assertTrue(reply["saved"])
        self.assertEqual(reply["percent"], 110)
        self.assertIn('"1.69"', (self.cfg / "autoexec.cfg").read_text())
        self.assertEqual(self.webui._brightness_check(self.state, {})["state"], "quiet")

    def test_config_read_from_account_folder_when_page_never_scanned(self):
        self.state.cfg_scan = None
        prefs = {"ui": {}, "accounts": {"111": {"cfg_folder": str(self.cfg)}}}
        with mock.patch("cs2cfg.cli.load_prefs", return_value=prefs):
            offer = self.webui._brightness_check(self.state, {})
        self.assertEqual(offer["state"], "offer")
        self.assertIsNotNone(self.state.cfg_scan)

    def test_settings_view_never_saves_brightness_silently(self):
        _result, adopted = self.webui._adopt_game_values(
            self.state, self.state.cfg_scan, {"r_fullscreen_gamma": "1.69"}, time.time())
        self.assertEqual(adopted, [])
        self.assertEqual((self.cfg / "autoexec.cfg").read_text(), 'r_fullscreen_gamma "2.5"\n')

    def test_stale_answer_is_refused(self):
        reply = self.webui._brightness_answer(self.state, {"save": True, "key": "2.5000->1.0000"})
        self.assertFalse(reply["ok"])
        self.assertEqual((self.cfg / "autoexec.cfg").read_text(), 'r_fullscreen_gamma "2.5"\n')


if __name__ == "__main__":
    unittest.main()
