"""The demo endpoints: what they write, and what they refuse.

Everything runs against a throwaway game folder with preferences stubbed out,
so no real install or saved preference is touched.
"""

import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from cs2cfg import demos, webui


class _Prefs:
    """A stand-in for the on-disk preferences."""

    def __init__(self):
        self.data = {"ui": {}}

    def load(self):
        return self.data

    def save(self, prefs):
        self.data = prefs


class Picking(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.install = Path(self.tmp.name) / "CS2"
        self.replays = self.install / "game" / "csgo" / "replays"
        self.cfg = self.install / "game" / "csgo" / "cfg" / "mrwhiteer"
        self.replays.mkdir(parents=True)
        self.cfg.mkdir(parents=True)
        (self.cfg / "autoexec.vcfg").write_text("// mine\n", encoding="utf-8")
        (self.replays / "faceit_0e4d6c2a_demirage.dem").write_bytes(b"x")
        self.state = types.SimpleNamespace(
            steam_root=Path(self.tmp.name), cs2_install=self.install,
            cfg_folder="mrwhiteer", demo=None, users=[],
            # _replays refreshes before answering; there is nothing to detect
            # here and detection is slow, so it is a no-op.
            refresh=lambda *a, **k: None)
        self.prefs = _Prefs()

    def tearDown(self):
        self.tmp.cleanup()

    def _pick(self, body):
        with mock.patch("cs2cfg.cli.load_prefs", self.prefs.load), \
             mock.patch("cs2cfg.cli.save_prefs", self.prefs.save):
            return webui._demo_pick(self.state, body)

    def _keyfile(self):
        return (self.cfg / webui.DEMO_CFG).read_text(encoding="utf-8")

    def _written(self):
        """The file the key execs -- where the chosen demo actually lives."""
        return (self.cfg / webui.DEMO_NOW).read_text(encoding="utf-8")

    def test_the_hook_execs_the_file_holding_the_choice(self):
        """Two files on purpose, because they change at different times: the
        hook is written once, the choice is rewritten every pick. Nothing is
        bound to a key -- the demo plays on launch by itself."""
        out = self._pick({"name": "faceit_0e4d6c2a_demirage.dem"})
        self.assertTrue(out["ok"])
        self.assertIn('exec "mrwhiteer/' + webui.DEMO_NOW + '"', self._keyfile())
        self.assertNotIn("bind", self._keyfile())
        self.assertIn("replays/faceit_0e4d6c2a_demirage", self._written())

    def test_choosing_another_demo_rewrites_only_the_payload(self):
        """What makes it work mid-session: the bind never moves."""
        self._pick({"name": "faceit_0e4d6c2a_demirage.dem"})
        first = self._keyfile()
        (self.replays / "faceit_11111111_denuke.dem").write_bytes(b"x")
        self._pick({"name": "faceit_11111111_denuke.dem"})
        self.assertEqual(self._keyfile(), first, "the bind should not have moved")
        self.assertIn("replays/faceit_11111111_denuke", self._written())
        self.assertNotIn("demirage", self._written())

    def test_it_remembers_the_pick(self):
        self._pick({"name": "faceit_0e4d6c2a_demirage.dem", "key": "F8"})
        self.assertEqual(self.prefs.data["ui"]["demo_pick"],
                         "faceit_0e4d6c2a_demirage.dem")
        self.assertEqual(self.prefs.data["ui"]["demo_key"], "F8")

    def test_it_links_the_file_from_the_autoexec_once(self):
        for _ in range(3):
            self._pick({"name": "faceit_0e4d6c2a_demirage.dem"})
        text = (self.cfg / "autoexec.vcfg").read_text(encoding="utf-8")
        self.assertEqual(text.count(webui.DEMO_CFG), 1)
        self.assertIn("// mine", text)

    def test_clearing_leaves_no_key_playing_last_weeks_demo(self):
        self._pick({"name": "faceit_0e4d6c2a_demirage.dem"})
        out = self._pick({"name": ""})
        self.assertTrue(out["cleared"])
        self.assertNotIn("playdemo", self._written())

    def test_a_demo_that_is_not_there_is_refused(self):
        """The name arrives from the page and ends up in a config file."""
        out = self._pick({"name": "../../../../evil.dem"})
        self.assertFalse(out["ok"])
        self.assertFalse((self.cfg / webui.DEMO_CFG).exists())

    def test_it_does_not_touch_the_generated_performance_config(self):
        perf = self.cfg / "autoperf.vcfg"
        perf.write_text("// applied earlier\n", encoding="utf-8")
        self._pick({"name": "faceit_0e4d6c2a_demirage.dem"})
        self.assertEqual(perf.read_text(encoding="utf-8"), "// applied earlier\n")


class WatchingOnLaunch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.install = Path(self.tmp.name) / "CS2"
        self.replays = self.install / "game" / "csgo" / "replays"
        self.replays.mkdir(parents=True)
        (self.replays / "faceit_0e4d6c2a_demirage.dem").write_bytes(b"x")

    def tearDown(self):
        self.tmp.cleanup()

    def test_arguments_go_through_applaunch_not_the_url(self):
        """steam://rungameid accepts the URL and silently drops everything
        after the app id, so launching "into" a demo that way started the game
        and left it in the menu. -applaunch is the documented way to pass a
        command line, and it is the only one that works."""
        from cs2cfg import launcher

        extra = "+" + demos.play_command("faceit_0e4d6c2a_demirage.dem").replace('"', "")
        self.assertEqual(extra, "+playdemo replays/faceit_0e4d6c2a_demirage")

        fake = Path(self.tmp.name) / "steam.exe"
        fake.write_text("", encoding="utf-8")
        with mock.patch.object(launcher, "steam_exe", return_value=fake), \
             mock.patch.object(launcher, "start_steam_and_wait", return_value=True), \
             mock.patch.object(launcher.subprocess, "Popen") as run:
            launcher.launch_via_steam(extra)
        argv = run.call_args[0][0]
        self.assertEqual(argv[1:], ["-applaunch", launcher.APP_ID,
                                    "+playdemo", "replays/faceit_0e4d6c2a_demirage"])

    def test_the_demo_path_survives_as_one_argument(self):
        """Split wrongly, "+playdemo" and the path become separate tokens or
        the path loses its tail, and the game opens on the menu again."""
        from cs2cfg import launcher

        fake = Path(self.tmp.name) / "steam.exe"
        fake.write_text("", encoding="utf-8")
        with mock.patch.object(launcher, "steam_exe", return_value=fake), \
             mock.patch.object(launcher, "start_steam_and_wait", return_value=True), \
             mock.patch.object(launcher.subprocess, "Popen") as run:
            launcher.launch_via_steam("+playdemo replays/faceit_ab997f74_dedust2")
        argv = run.call_args[0][0]
        self.assertEqual(argv[-1], "replays/faceit_ab997f74_dedust2")

    def test_a_plain_launch_still_goes_through_the_url(self):
        """No arguments, no need for Steam's path -- the URL starts Steam
        itself if it is closed."""
        from cs2cfg import launcher

        with mock.patch.object(launcher.subprocess, "Popen") as opened:
            launcher.launch_via_steam("")
        # Through the shell, like a shortcut, so Steam is never the app's child.
        self.assertEqual(opened.call_args[0][0], ["explorer.exe", launcher.STEAM_RUN_URL])

    def test_a_missing_steam_exe_still_launches_the_game(self):
        """Without the demo beats not starting at all."""
        from cs2cfg import launcher

        with mock.patch.object(launcher, "steam_exe", return_value=None), \
             mock.patch.object(launcher, "start_steam_and_wait", return_value=True), \
             mock.patch.object(launcher.subprocess, "Popen") as opened:
            launcher.launch_via_steam("+playdemo replays/x")
        self.assertEqual(opened.call_args[0][0], ["explorer.exe", launcher.STEAM_RUN_URL])

    def test_only_a_demo_that_exists_can_be_launched_into(self):
        listed = {d["name"] for d in demos.installed(self.replays)}
        self.assertIn("faceit_0e4d6c2a_demirage.dem", listed)
        self.assertNotIn("../../evil.dem", listed)


class TheScoreboardOutlivesItsWindow(unittest.TestCase):
    """Reported from a running copy: "Cannot set properties of null".

    The download row lives inside the scoreboard window, a download outlives
    that window, and everything that reports on a download -- a poller, a late
    failure, a cancelled request -- arrives whenever it arrives. Three places
    wrote to the row directly, so closing the window mid-download threw.

    Asserted on the page source: there is no browser in this suite, and the
    behaviour was checked in one with the window closed.
    """

    @classmethod
    def setUpClass(cls):
        from cs2cfg import paths

        cls.page = (paths.bundle_root() / "web" / "index.html").read_text(
            encoding="utf-8", errors="replace")

    def test_nothing_writes_to_the_row_directly(self):
        self.assertNotIn('$("mstat-get").innerHTML', self.page)

    def test_there_is_one_guarded_way_in(self):
        """One place to guard rather than three, because the fourth writer
        would have repeated the same mistake."""
        self.assertIn("function sayInGetRow(", self.page)
        self.assertIn("  if (!row) return false;", self.page)

    def test_every_writer_uses_it(self):
        # The definition plus the three callers that used to write directly.
        self.assertGreaterEqual(self.page.count("sayInGetRow("), 4)


class TheKeyDoesNotLinger(unittest.TestCase):
    """Watch binds the demo as a fallback for that one launch. A key that
    silently loads last week's match three sessions later is worse than no
    key, so the next ordinary launch clears it -- while a bind asked for
    deliberately is left alone."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.install = Path(self.tmp.name) / "CS2"
        self.replays = self.install / "game" / "csgo" / "replays"
        self.cfg = self.install / "game" / "csgo" / "cfg" / "mrwhiteer"
        self.replays.mkdir(parents=True)
        self.cfg.mkdir(parents=True)
        (self.cfg / "autoexec.vcfg").write_text("// mine\n", encoding="utf-8")
        (self.replays / "faceit_0e4d6c2a_demirage.dem").write_bytes(b"x")
        self.state = types.SimpleNamespace(
            steam_root=Path(self.tmp.name), cs2_install=self.install,
            cfg_folder="mrwhiteer", demo=None, users=[],
            refresh=lambda *a, **k: None)
        self.prefs = _Prefs()

    def tearDown(self):
        self.tmp.cleanup()

    def _with_prefs(self, fn):
        with mock.patch("cs2cfg.cli.load_prefs", self.prefs.load), \
             mock.patch("cs2cfg.cli.save_prefs", self.prefs.save):
            return fn()

    def _pick(self, **body):
        body.setdefault("name", "faceit_0e4d6c2a_demirage.dem")
        return self._with_prefs(lambda: webui._demo_pick(self.state, body))

    def _launch(self, watching):
        return self._with_prefs(lambda: webui._settle_demo(self.state, watching))

    def _bind(self):
        """The payload: what the key would actually play."""
        return (self.cfg / webui.DEMO_NOW).read_text(encoding="utf-8")

    def test_a_watch_bind_is_gone_by_the_next_launch(self):
        self._pick(once=True)
        self.assertIn("playdemo", self._bind())
        self.assertTrue(self._launch(watching=False))
        self.assertNotIn("playdemo", self._bind())

    def test_it_survives_the_launch_it_was_made_for(self):
        """Cleared before the next launch, not after the one it serves."""
        self._pick(once=True)
        self.assertFalse(self._launch(watching=True))
        self.assertIn("playdemo", self._bind())

    def test_a_deliberate_bind_is_left_alone(self):
        self._pick(once=False)
        self.assertFalse(self._launch(watching=False))
        self.assertIn("playdemo", self._bind())

    def test_clearing_happens_once_and_then_stops(self):
        self._pick(once=True)
        self.assertTrue(self._launch(watching=False))
        self.assertFalse(self._launch(watching=False))

    def test_the_remembered_pick_is_dropped_too(self):
        self._pick(once=True)
        self._launch(watching=False)
        from cs2cfg import profiles

        # Read it back the way the application does, rather than guessing
        # which half of the preferences it landed in.
        ui = profiles.ui_for(self.prefs.data, webui._active_account(self.state))
        self.assertFalse(ui.get("demo_pick"))
        self.assertFalse(ui.get("demo_once"))

    def test_the_players_own_autoexec_is_not_touched(self):
        self._pick(once=True)
        self._launch(watching=False)
        self.assertIn("// mine",
                      (self.cfg / "autoexec.vcfg").read_text(encoding="utf-8"))

    def test_a_missing_install_does_not_raise(self):
        self._pick(once=True)
        self.state.cs2_install = None
        self._launch(watching=False)   # must not raise


class DemoButtonsOwnTheirNames(unittest.TestCase):
    """The demo buttons are found by a click handler on the whole document.

    The profile rail in the title bar marks Competitive / Balanced / Quality
    with data-pick, so a demo handler looking for [data-pick] read every
    profile click as "choose the demo called 'balanced'" and showed an error.
    """

    @classmethod
    def setUpClass(cls):
        import re
        from cs2cfg import paths

        cls.page = (paths.bundle_root() / "web" / "index.html").read_text(
            encoding="utf-8", errors="replace")
        cls.re = re

    def test_the_demo_handler_only_answers_demo_buttons(self):
        for name in ("pick", "watch", "live"):
            self.assertIn(f'e.target.closest("[data-demo-{name}]")', self.page)
            self.assertNotIn(f'e.target.closest("[data-{name}]")', self.page)

    def test_the_demo_rows_use_the_demo_names(self):
        self.assertIn('data-demo-pick="', self.page)
        self.assertIn('data-demo-watch="', self.page)
        self.assertIn('data-demo-live="', self.page)

    def test_no_page_wide_handler_listens_for_the_profile_attribute(self):
        # The profile rail handles its own clicks on its own root element.
        self.assertIsNone(self.re.search(
            r'document\.addEventListener\("click"[^\n]*\n(?:[^\n]*\n){0,6}'
            r'[^\n]*closest\("\[data-pick\]"\)', self.page))


if __name__ == "__main__":
    unittest.main()
