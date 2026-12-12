"""Workshop: one button for a set-up practice map; keys come back on leaving."""

from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cs2cfg import applynow, cfgscan, mapconfig, workshop  # noqa: E402
from sandbox import redirect_backups, redirect_layouts  # noqa: E402

FILES = {
    "mrwhiteer/autoexec.vcfg": (
        'exec "mrwhiteer/mainsettings/key_binds.vcfg"\n'
        'exec "mrwhiteer/mainsettings/scripts.vcfg"\n'
        'bind "scancode69" "exec cs2cfg_apply_now"\n'
    ),
    "mrwhiteer/mainsettings/key_binds.vcfg": (
        'bind "scancode8" "+use"\n'
        'bind "mouse3" "player_ping"\n'
        'bind "scancode9" "+lookatweapon"\n'
        'bind "scancode26" "+forward"\n'
    ),
    "mrwhiteer/lan/utility.vcfg": (
        'bind "scancode26" "+forward"\n'
        'bind "mouse3" "noclip"\n'
        'bind "scancode5" "bot_place"\n'
        'cl_crosshairsize "5"\n'
    ),
    "mrwhiteer/lan/5v5.vcfg": (
        'bind "scancode26" "+forward"\n'
        'bind "scancode20" "slot1"\n'
    ),
    "mrwhiteer/mainsettings/scripts.vcfg": (
        '// ---------------------------------------------\n'
        '// Made with Script Builder: {"name": "Talk and ping", "alias": "sb_talk_ping", '
        '"mode": "hold", "binding": "mouse5"}\n'
        'alias "+sb_talk_ping" "+voicerecord; player_ping"\n'
        'alias "-sb_talk_ping" "-voicerecord"\n'
        'bind "mouse5" "+sb_talk_ping"\n'
        'echo "Talk and ping"\n'
        '\n'
        '// ---------------------------------------------\n'
        '// Made with Script Builder: {"name": "Alt knife", "alias": "sb_alt_knife", '
        '"mode": "shift", "binding": "mouse4", "target": "scancode20", "cancel": ["scancode21"]}\n'
        'alias "+sb_alt_knife" "bind scancode20 slot3"\n'
        'alias "-sb_alt_knife" "bind scancode20 +lookatweapon"\n'
        'bind "mouse4" "+sb_alt_knife"\n'
        'echo "Alt knife"\n'
    ),
}


class FakeWatch(mapconfig.MapWatch):
    pass


class Case(unittest.TestCase):
    def setUp(self):
        redirect_backups(self)
        redirect_layouts(self)
        self.sandbox = Path(tempfile.mkdtemp(prefix="cs2cfg-ws-"))
        self.addCleanup(shutil.rmtree, self.sandbox, ignore_errors=True)
        self.cfg_root = self.sandbox / "cfg"
        for relative, text in FILES.items():
            path = self.cfg_root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        for target, name in ((mapconfig, "map-setups.json"), (workshop, "workshop.json")):
            patch = mock.patch.object(target, "_store", return_value=self.sandbox / name)
            patch.start()
            self.addCleanup(patch.stop)
        offline = mock.patch.object(workshop, "_fetch_index", return_value=None)
        offline.start()
        self.addCleanup(offline.stop)
        self.result = cfgscan.scan(self.cfg_root / "mrwhiteer", cfg_root=self.cfg_root)
        self.pressed = []
        self.front = True
        self.watch = FakeWatch(lambda: self.result, lambda r: applynow.refresh(r, running=True),
                               press=self._press, in_front=lambda: self.front)
        shared = mock.patch.object(mapconfig, "_shared", self.watch)
        shared.start()
        self.addCleanup(shared.stop)
        mapconfig.remember_baseline(self.result, {})

    def _press(self, key):
        self.pressed.append(key)
        return True

    def send(self, map_id="", activity="menu", **extra):
        payload = {"map": {"name": map_id, "phase": "live"} if map_id else {},
                   "player": {"activity": activity}, "provider": {"steamid": "1"}, **extra}
        self.watch.feed(payload)
        return workshop.feed(payload, self.watch)

    def apply_text(self):
        return applynow.path_for(self.result).read_text(encoding="utf-8")


class TestConfig(Case):
    def test_utility_cfg_has_practice_settings_and_mouse5_job(self):
        workshop.set_profile(self.result, "utility", "")
        text = workshop.plan(self.result, "utility")["text"]
        for line in ("sv_cheats 1", "sv_infinite_ammo 1", "sv_grenade_trajectory_prac_pipe 1",
                     "mp_buy_anywhere 1", "bot_kick"):
            self.assertIn(line, text)
        self.assertIn('alias "+cs2cfg_ws_voice_rethrow" "+voicerecord; sv_rethrow_last_grenade"', text)
        self.assertIn('alias "-cs2cfg_ws_voice_rethrow" "-voicerecord"', text)
        self.assertIn('bind "mouse5" "+cs2cfg_ws_voice_rethrow"', text)

    def test_5v5_cfg_fills_teams_with_bots(self):
        workshop.set_option("5v5", "difficulty", 3)
        workshop.set_profile(self.result, "5v5", "")
        text = workshop.plan(self.result, "5v5")["text"]
        self.assertIn("bot_quota 9", text)
        self.assertIn("bot_difficulty 3", text)
        self.assertIn("mp_maxrounds 24", text)
        self.assertNotIn("sv_cheats 1", text)

    def test_page_cannot_smuggle_keys_or_commands(self):
        workshop.set_binds("utility", [{"key": "mouse5", "action": "quit"},
                                       {"key": "mouse1", "action": "noclip"},
                                       {"key": "x; quit", "action": "noclip"},
                                       {"key": "scancode20", "action": "noclip"},
                                       {"key": "scancode20", "action": "rethrow"}])
        self.assertEqual(workshop.load()["binds"]["utility"],
                         [{"key": "scancode20", "action": "noclip"}])
        workshop.set_binds("5v5", [{"key": "mouse5", "action": "noclip"}])
        self.assertEqual(workshop.load()["binds"]["5v5"], [])

    def test_launch_args(self):
        out = workshop.start(self.result, "utility", "Mirage", running=False)
        self.assertEqual(out["launch"], "+game_type 0 +game_mode 1 +map de_mirage +exec cs2cfg_workshop")
        self.assertTrue((self.cfg_root / workshop.CFG_NAME).is_file())

    def test_refused_in_a_match(self):
        with self.assertRaises(ValueError):
            workshop.start(self.result, "utility", "de_mirage", running=True, in_match=True)


class TestOptions(Case):
    def test_options_change_the_cfg_and_refuse_odd_values(self):
        workshop.set_option("utility", "grenade_path", False)
        workshop.set_option("utility", "bots", 5)
        text = workshop.plan(self.result, "utility")["text"]
        self.assertIn("sv_grenade_trajectory_prac_pipe 0", text)
        self.assertIn("bot_quota 5", text)
        with self.assertRaises(ValueError):
            workshop.set_option("utility", "bots", 50)
        with self.assertRaises(ValueError):
            workshop.set_option("utility", "sv_cheats", 1)

    def test_old_difficulty_moves_into_5v5_options(self):
        (self.sandbox / "workshop.json").write_text('{"difficulty": 1}', encoding="utf-8")
        self.assertEqual(workshop.load()["options"]["5v5"]["difficulty"], 1)


class TestProfiles(Case):
    def test_profiles_named_for_a_mode_are_linked_by_themselves(self):
        workshop.add_mode("Other.vcfg", "sv_cheats 1\n")   # saves before any link
        out = workshop.summary(self.result)
        self.assertEqual(out["modes"]["utility"]["profile"]["file"], "mrwhiteer/lan/utility.vcfg")
        self.assertEqual(out["modes"]["5v5"]["profile"]["file"], "mrwhiteer/lan/5v5.vcfg")
        workshop.set_profile(self.result, "utility", "")
        self.assertIsNone(workshop.summary(self.result)["modes"]["utility"]["profile"])

    def test_profile_is_the_session_keyboard_and_edits_show_up(self):
        workshop.set_profile(self.result, "utility", "mrwhiteer/lan/utility.vcfg")
        made = workshop.plan(self.result, "utility")
        self.assertIn('exec "mrwhiteer/lan/utility.vcfg"', made["text"])
        # A separate keyboard: keys the profile leaves out are off.
        self.assertIn('unbind "scancode9"', made["text"])
        # Script Builder keys stay on their scripts.
        self.assertNotIn('unbind "mouse4"', made["text"])
        self.assertEqual(made["files"], ["mrwhiteer/lan/utility.vcfg"])
        # Edited on the Controls tab: the next session has it.
        path = self.cfg_root / "mrwhiteer/lan/utility.vcfg"
        path.write_text(path.read_text() + 'bind "scancode9" "+lookatweapon"\n')
        self.result = cfgscan.scan(self.cfg_root / "mrwhiteer", cfg_root=self.cfg_root)
        self.assertNotIn('unbind "scancode9"', workshop.plan(self.result, "utility")["text"])

    def test_profile_keys_and_settings_go_back_on_leaving(self):
        workshop.set_profile(self.result, "utility", "mrwhiteer/lan/utility.vcfg")
        workshop.start(self.result, "utility", "de_mirage", running=False)
        self.send("de_mirage", "playing")
        text = mapconfig.reset_text(self.result, mapconfig.setups_for(mapconfig.load(), self.result))
        self.assertIn('bind "mouse3" "player_ping"', text)
        self.assertIn('bind "scancode9" "+lookatweapon"', text)
        self.assertIn("cl_crosshairsize", text)
        self.assertIn('bind "mouse5" "+sb_talk_ping"', text)

    def test_profile_that_rewires_a_scripts_key_is_flagged(self):
        workshop.set_profile(self.result, "5v5", "mrwhiteer/lan/5v5.vcfg")
        problems = workshop.plan(self.result, "5v5")["problems"]
        self.assertEqual(len(problems), 1)
        self.assertIn("5v5", problems[0])
        with self.assertRaises(ValueError):
            workshop.start(self.result, "5v5", "de_mirage", running=False)


class TestMapList(Case):
    BASE = "https://raw.githubusercontent.com/MurkyYT/cs2-map-icons/main/"
    INDEX = {"maps": {
        "de_mirage": {"display_name": "Mirage", "path": BASE + "images/de_mirage.png",
                      "thumb_paths": [BASE + "images/thumbs/de_mirage_1_png.png",
                                      BASE + "images/thumbs/de_mirage_png.png"]},
        "de_brewery": {"display_name": "Brewery", "path": BASE + "images/de_brewery.png",
                       "thumb_paths": [BASE + "images/thumbs/de_brewery_png.png"]},
        "ar_baggage": {"display_name": "Baggage", "path": BASE + "images/ar_baggage.png"},
        "de_evil": {"display_name": "Evil", "path": "https://evil.example/x.png\" onerror=\"x"},
    }}

    def test_pictures_and_icons_from_the_map_icons_list(self):
        maps = workshop.map_list(fetch=lambda: self.INDEX)
        ids = [m["id"] for m in maps]
        self.assertEqual(ids[:2], ["de_mirage", "de_dust2"])     # competitive maps first
        self.assertIn("de_brewery", ids)                          # new maps show up
        self.assertNotIn("ar_baggage", ids)                       # arms race is not for this
        mirage = maps[0]
        self.assertEqual(mirage["picture"], self.BASE + "images/thumbs/de_mirage_png.png")
        self.assertEqual(mirage["icon"], self.BASE + "images/de_mirage.png")
        evil = next(m for m in maps if m["id"] == "de_evil")
        self.assertEqual(evil["icon"], "")                        # only that repository's images

    def test_kept_for_a_day_and_used_offline(self):
        workshop.map_list(fetch=lambda: self.INDEX)
        calls = []
        maps = workshop.map_list(fetch=lambda: calls.append(1))
        self.assertEqual(calls, [])
        self.assertIn("de_brewery", [m["id"] for m in maps])
        workshop.start(self.result, "utility", "de_brewery", running=False)


class TestStars(Case):
    def test_starred_maps_go_on_top_in_star_order(self):
        workshop.set_star("de_nuke", True)
        workshop.set_star("cs_office", True)
        maps = workshop.summary(self.result)["maps"]
        self.assertEqual([m["id"] for m in maps[:3]], ["de_nuke", "cs_office", "de_mirage"])
        self.assertTrue(maps[0]["star"])
        self.assertEqual([m["id"] for m in maps].count("de_nuke"), 1)
        workshop.set_star("de_nuke", False)
        self.assertEqual(workshop.summary(self.result)["maps"][0]["id"], "cs_office")
        with self.assertRaises(ValueError):
            workshop.set_star("../x", True)


class TestOwnModes(Case):
    TEXT = ('sv_cheats 1\nmp_roundtime 60\nbot_quota 2\n'
            'bind "mouse3" "noclip"\nalias "!heal" "ent_fire !self sethealth 999"\n'
            'cl_crosshairsize "5"\n')

    def test_upload_becomes_a_mode_and_runs_its_file(self):
        mode = workshop.add_mode("Retake_practice.vcfg", self.TEXT)
        self.assertEqual(mode, "c_retake_practice")
        out = workshop.summary(self.result)
        self.assertIn(mode, out["order"])
        self.assertEqual(out["modes"][mode]["name"], "Retake practice")
        workshop.set_profile(self.result, mode, "")
        text = workshop.plan(self.result, mode)["text"]
        self.assertIn('bind "mouse3" "noclip"', text)
        self.assertIn("bot_quota 2", text)

    def test_refuses_map_quit_and_exec(self):
        for bad in ("map de_dust2\n", "quit\n", 'exec "other.cfg"\n', "\n// nothing\n"):
            with self.assertRaises(ValueError):
                workshop.add_mode("x.vcfg", bad)
        with self.assertRaises(ValueError):
            workshop.add_mode("big.vcfg", "sv_cheats 1\n" * 10000)

    def test_its_keys_settings_and_scripts_go_back(self):
        mode = workshop.add_mode("Retake.vcfg", self.TEXT)
        workshop.set_profile(self.result, mode, "")
        workshop.start(self.result, mode, "de_inferno", running=False)
        self.send("de_inferno", "playing")
        text = mapconfig.reset_text(self.result, mapconfig.setups_for(mapconfig.load(), self.result))
        self.assertIn('bind "mouse3" "player_ping"', text)
        self.assertIn("cl_crosshairsize", text)
        self.assertNotIn("bot_quota", text)     # server only, dies with the map

    def test_remove(self):
        mode = workshop.add_mode("Retake.vcfg", self.TEXT)
        workshop.remove_mode(mode)
        self.assertNotIn(mode, workshop.summary(self.result)["order"])
        with self.assertRaises(ValueError):
            workshop.start(self.result, mode, "de_inferno", running=False)


class TestScriptBuilderKeys(Case):
    def test_keys_scripts_use(self):
        used = workshop.builder_keys(self.result)
        self.assertEqual(used["mouse5"]["role"], "runs")
        self.assertEqual(used["mouse4"]["role"], "runs")
        self.assertEqual(used["scancode20"]["role"], "changed")
        self.assertEqual(used["scancode21"]["role"], "changed")   # stop key

    def test_key_a_script_rewires_is_refused_unless_its_shift_key_is_swapped(self):
        used = workshop.builder_keys(self.result)
        alone = [{"key": "scancode20", "action": "noclip"}]
        self.assertTrue(workshop.check_binds(alone, used))
        both = alone + [{"key": "mouse4", "action": "rethrow"}]
        self.assertEqual(workshop.check_binds(both, used), [])
        # A key a script runs on is fine: paused, then back.
        self.assertEqual(workshop.check_binds(workshop.DEFAULT_BINDS["utility"], used), [])

    def test_start_refuses_a_breaking_swap(self):
        workshop.set_binds("utility", [{"key": "scancode20", "action": "noclip"}])
        with self.assertRaises(ValueError):
            workshop.start(self.result, "utility", "de_mirage", running=False)


class TestSession(Case):
    def test_open_game_full_round_trip_puts_script_key_back(self):
        workshop.start(self.result, "utility", "de_mirage", running=True)
        applynow.refresh(self.result, running=True)
        self.assertIn(workshop.GO_LINE, self.apply_text())

        # Main menu, CS2 in front: one press loads the map.
        self.assertEqual(self.send(), "loading")
        self.assertEqual(self.pressed, ["scancode69"])
        self.assertIn(workshop.GO_LINE, self.apply_text())   # not rewritten under the game

        # Map up: Workshop settings applied once, go line gone.
        self.assertEqual(self.send("de_mirage", "playing"), "applied")
        self.assertEqual(len(self.pressed), 2)
        text = self.apply_text()
        self.assertIn(workshop.EXEC_LINE, text)
        self.assertNotIn(workshop.GO_LINE, text)
        self.assertFalse((self.cfg_root / workshop.GO_NAME).exists())
        self.assertEqual(self.send("de_mirage", "playing"), "")
        self.assertEqual(len(self.pressed), 2)
        self.assertTrue(mapconfig.load()["needs_reset"])

        # Back to the menu: the session ends and the put-back runs.
        self.assertEqual(self.send(), "left")
        self.assertIsNone(workshop.load()["session"])
        reset = (self.cfg_root / mapconfig.FILE_NAME)
        self.assertFalse(mapconfig.load()["needs_reset"])
        self.assertEqual(mapconfig.load().get("app_setups"), [])
        self.assertEqual(len(self.pressed), 3)
        text = self.apply_text()
        self.assertNotIn(workshop.EXEC_LINE, text)
        self.assertNotIn(workshop.GO_LINE, text)
        del reset

    def test_reset_lets_go_first_then_gives_mouse5_back_to_its_script(self):
        workshop.start(self.result, "utility", "de_mirage", running=False)
        self.send("de_mirage", "playing")
        text = mapconfig.reset_text(self.result, mapconfig.setups_for(mapconfig.load(), self.result))
        self.assertIn("-cs2cfg_ws_voice_rethrow", text)
        self.assertIn('bind "mouse5" "+sb_talk_ping"', text)
        self.assertLess(text.index("-cs2cfg_ws_voice_rethrow"), text.index('bind "mouse5"'))

    def test_quit_on_the_map_still_owes_the_put_back(self):
        workshop.start(self.result, "utility", "de_mirage", running=False)
        self.send("de_mirage", "playing")
        self.watch.game_closed()
        workshop.game_closed(self.result)
        self.assertIsNone(workshop.load()["session"])
        self.assertTrue(mapconfig.load()["needs_reset"])
        # Next launch, main menu: put back, then the Workshop setup is gone.
        self.send()
        self.assertFalse(mapconfig.load()["needs_reset"])
        self.assertEqual(mapconfig.load().get("app_setups"), [])

    def test_not_pressed_with_other_humans(self):
        workshop.start(self.result, "utility", "de_mirage", running=False)
        out = self.send("de_mirage", "playing",
                        allplayers={"1": {"steamid": "1"}, "2": {"steamid": "2"}})
        self.assertEqual(out, "")
        self.assertEqual(self.pressed, [])

    def test_waits_for_cs2_in_front(self):
        workshop.start(self.result, "utility", "de_mirage", running=True)
        self.front = False
        self.assertEqual(self.send(), "")
        self.front = True
        self.assertEqual(self.send(), "loading")

    def test_workshop_binds_not_buttons_you_changed(self):
        workshop.start(self.result, "utility", "de_mirage", running=False)
        owned = mapconfig.app_owned_filter(self.result)
        change = mock.Mock(source="Key binds", key="mouse5",
                           now="+cs2cfg_ws_voice_rethrow", was="+sb_talk_ping")
        self.assertTrue(owned(change))


if __name__ == "__main__":
    unittest.main()
