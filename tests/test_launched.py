import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cs2cfg import launched


class LaunchedAppsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        patcher = mock.patch.object(launched, "store_path",
                                    return_value=Path(self.tmp.name) / "launched.json")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.tmp.cleanup)

    def run_close(self, up, **kw):
        state = {"up": set(up)}
        stopped = []

        def stopper(exe):
            stopped.append(exe)
            state["up"].discard(exe.lower())
            return True

        out = launched.close_all(names=lambda: frozenset(state["up"]), stopper=stopper, **kw)
        return out, stopped, state

    def test_note_once(self):
        launched.note(r"C:\X\CrosshairX.exe", "Crosshair X")
        launched.note("crosshairx.exe", "Crosshair X")
        self.assertEqual([i["exe"] for i in launched.listed()], ["CrosshairX.exe"])

    def test_closes_only_what_it_started(self):
        launched.note("CrosshairX.exe", "Crosshair X")
        launched.note("FACEIT.exe", "FACEIT")
        out, stopped, _ = self.run_close({"crosshairx.exe", "faceit.exe", "obs64.exe"})
        self.assertEqual(sorted(stopped), ["CrosshairX.exe", "FACEIT.exe"])
        self.assertEqual(launched.listed(), [])

    def test_not_running_is_skipped(self):
        launched.note("CrosshairX.exe")
        out, stopped, _ = self.run_close(set())
        self.assertEqual(stopped, [])
        self.assertEqual(launched.listed(), [])

    def test_faceit_waits_for_game(self):
        launched.note("faceitclient.exe", "FACEIT Anti-Cheat")
        launched.note("CrosshairX.exe", "Crosshair X")
        out, stopped, _ = self.run_close({"faceitclient.exe", "crosshairx.exe", "cs2.exe"})
        self.assertEqual(stopped, ["CrosshairX.exe"])
        self.assertEqual(out["kept"], ["FACEIT Anti-Cheat"])
        self.assertEqual([i["exe"] for i in launched.listed()], ["faceitclient.exe"])

    def test_wait_for_game_then_close(self):
        launched.note("faceitclient.exe", "FACEIT Anti-Cheat")
        up = {"faceitclient.exe", "cs2.exe"}
        stopped = []

        def sleep(_):
            up.discard("cs2.exe")       # the game closes

        def stopper(exe):
            stopped.append(exe)
            up.discard(exe.lower())
            return True

        launched.close_all(wait_for_game=True, sleep=sleep,
                           names=lambda: frozenset(up), stopper=stopper)
        self.assertEqual(stopped, ["faceitclient.exe"])

    def test_wait_stops_when_app_reopens(self):
        launched.note("faceitclient.exe")
        out = launched.close_all(wait_for_game=True, stop_waiting=lambda: True,
                                 sleep=lambda _: self.fail("should not wait"),
                                 names=lambda: frozenset({"faceitclient.exe", "cs2.exe"}),
                                 stopper=lambda e: True)
        self.assertTrue(out["ok"])

    def test_start_prunes_closed(self):
        launched.note("CrosshairX.exe")
        launched.note("FACEIT.exe")
        with mock.patch.object(launched, "_running", return_value=frozenset({"faceit.exe"})):
            launched.on_app_start()
        self.assertEqual([i["exe"] for i in launched.listed()], ["FACEIT.exe"])


if __name__ == "__main__":
    unittest.main()
