"""Regression tests for the Dec 2026 bug sweep across the app's tools."""

from __future__ import annotations

import json
import shutil
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cs2cfg import (autosync, configbundle, history, inventory, mapconfig,  # noqa: E402
                    scriptgen, sessionwatch, updates)
from cs2cfg.mouse import control  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_mapconfig import MapCase  # noqa: E402


class Updates(unittest.TestCase):
    def test_rate_limit_does_not_leave_the_panel_on_checking(self):
        checker = updates.Checker(current="1.0.0")
        checker._latest = updates.Release(version="1.4.0")
        checker._state = updates.AVAILABLE
        limited = updates.RateLimited(updates.Rate(60, 0, time.time() + 600))
        with mock.patch.object(updates, "configured", lambda: True), \
             mock.patch.object(updates, "fetch_latest", side_effect=limited):
            checker.check_once()
        self.assertEqual(checker._state, updates.AVAILABLE)


class MapSetups(MapCase):
    def watch(self, captured):
        return mapconfig.MapWatch(lambda: self.result, lambda r: None,
                                  press=lambda key: True, in_front=lambda: True,
                                  capture=lambda: captured.append(1))

    def test_baseline_is_read_once_per_game_session(self):
        captured = []
        watch = self.watch(captured)
        for _ in range(5):
            watch.feed({"map": {"name": "de_dust2"}, "player": {"activity": "playing"}})
        self.assertEqual(len(captured), 1)
        watch.game_closed()
        watch.feed({"map": {}, "player": {"activity": "menu"}})
        self.assertEqual(len(captured), 2)

    def test_no_baseline_right_after_a_put_back(self):
        """CS2's saved files still hold the practice binds at that point."""
        self.turn_on(["de_mirage"])
        mapconfig.update({"needs_reset": True})
        captured = []
        watch = self.watch(captured)
        watch.feed({"map": {}, "player": {"activity": "menu"}})
        self.assertFalse(mapconfig.load()["needs_reset"])
        watch.feed({"map": {}, "player": {"activity": "menu"}})
        self.assertEqual(captured, [])

    def test_switching_off_the_last_setup_keeps_an_owed_reset(self):
        self.turn_on(["de_mirage"])
        mapconfig.update({"needs_reset": True})
        out = mapconfig.set_setup(self.result, "mrwhiteer/lan/warmup.vcfg", False, [])
        self.assertTrue(mapconfig.load()["needs_reset"])
        self.assertTrue(mapconfig.reset_path(self.result).is_file())
        self.assertFalse(any(s["on"] for s in out["setups"]))
        self.assertFalse(mapconfig.belongs(mapconfig.setups_for(mapconfig.load(), self.result),
                                           "de_mirage"))
        mapconfig.update({"needs_reset": False})
        self.assertEqual(mapconfig.load()["setups"], [])

    def test_navigation_keys_are_sent_as_extended_keys(self):
        self.assertIn(0x2D, mapconfig._EXTENDED_VKS)      # Insert
        self.assertIn(0x23, mapconfig._EXTENDED_VKS)      # End
        self.assertNotIn(0x60, mapconfig._EXTENDED_VKS)   # numpad 0


class GameSessions(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cs2cfg-hist-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        patch = mock.patch.object(history, "_path", return_value=self.tmp / "history.json")
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_session_left_open_is_closed_when_the_game_is_not_running(self):
        history.session_started(100.0)       # app closed while CS2 ran
        watcher = sessionwatch.Watcher(is_running=lambda: False)
        watcher._stop.set()
        watcher._run()
        self.assertTrue(history._load()["sessions"][-1]["end"])

    def test_a_failed_history_write_does_not_stop_the_watcher(self):
        up = [True]
        watcher = sessionwatch.Watcher(is_running=lambda: up[0])
        with mock.patch.object(history, "session_started", side_effect=OSError("locked")):
            self.assertEqual(watcher.tick(), "started")
        up[0] = False
        with mock.patch.object(history, "request_review"):
            self.assertEqual(watcher.tick(), "closed")


class SyncWaitingForPermission(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cs2cfg-sync-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        patch = mock.patch.object(autosync, "_state_path", return_value=self.tmp / "sync.json")
        patch.start()
        self.addCleanup(patch.stop)

    def test_prefs_are_brought_in_once_not_every_round(self):
        bundle = {"prefs": {"theme": "cloud"}, "files": {"a.cfg": "x"}}
        with mock.patch("cs2cfg.profiles.remember") as remember:
            autosync.apply(bundle, {}, "1", None, False, apply_prefs=False)
        remember.assert_not_called()

    def test_a_new_cloud_copy_brings_prefs_in_again(self):
        autosync.save_pending("1", "aaa", prefs_applied=True)
        self.assertTrue(autosync.load_agreed()["1"]["prefs_applied"])
        autosync.save_pending("1", "aaa")
        self.assertTrue(autosync.load_agreed()["1"]["prefs_applied"])
        autosync.save_pending("1", "bbb")
        self.assertFalse(autosync.load_agreed()["1"]["prefs_applied"])


class ScriptBuilder(unittest.TestCase):
    def test_a_block_without_its_echo_line_stops_at_the_blank_line(self):
        text = "\n".join([
            "// ---", "// A", "// ---",
            scriptgen.MARK + json.dumps({"name": "A"}),
            'alias "a" "say a"',
            "",
            'bind "f5" "say mine"',
            "sensitivity 2",
        ])
        blocks = scriptgen.own_blocks(text)
        self.assertEqual(blocks[0]["last"], 5)

    def test_steps_do_not_keep_one_scans_values(self):
        first = scriptgen.steps()
        first[0]["back_default"] = "poisoned"
        self.assertNotEqual(scriptgen.steps()[0].get("back_default"), "poisoned")


class MouseRetries(unittest.TestCase):
    def test_an_old_retry_stops_once_newer_settings_are_applied(self):
        calls = []
        c = control.MouseControl(lambda: [])
        c.retry_every = 0.05
        real = c.apply

        def apply(settings):
            calls.append(dict(settings))
            return real(settings)
        c.apply = apply
        c.apply_later({"mouse_dpi": 800})
        time.sleep(0.02)
        c.apply_later({"mouse_dpi": 1600})
        time.sleep(0.3)
        later = calls[2:]
        self.assertTrue(later)
        self.assertTrue(all(s["mouse_dpi"] == 1600 for s in later))


class Inventory(unittest.TestCase):
    def test_inspect_link_is_filled_in(self):
        assets = [{"assetid": "42", "classid": "9", "instanceid": "0"}]
        link = ("steam://rungame/730/76561202255233023/+csgo_econ_action_preview"
                "%20S%owner_steamid%A%assetid%D123")
        descriptions = [{"classid": "9", "instanceid": "0", "market_hash_name": "x",
                         "actions": [{"link": link, "name": "Inspect in Game..."}]}]
        item = inventory._combine(assets, descriptions, "7656")[0]
        self.assertIn("S7656A42D123", item["inspect"])

    def test_knives_go_with_gloves(self):
        knife = {"asset_id": "1", "name": "★ Karambit", "type": "★ Covert Knife",
                 "rarity": "", "exterior": "", "weapon": "Karambit", "category": "",
                 "stattrak": False, "tradable": True, "marketable": True,
                 "icon": "", "inspect": ""}
        self.assertEqual(inventory.grouped([knife])[0]["name"], "Knives & gloves")


class ConfigInstall(unittest.TestCase):
    def test_an_ansi_config_is_read_not_refused(self):
        tmp = Path(tempfile.mkdtemp(prefix="cs2cfg-ansi-"))
        self.addCleanup(shutil.rmtree, tmp, ignore_errors=True)
        path = tmp / "autoexec.cfg"
        path.write_bytes("// café\nsensitivity 2\n".encode("cp1252"))
        self.assertIn("café", configbundle._read_config(path))


if __name__ == "__main__":
    unittest.main()
