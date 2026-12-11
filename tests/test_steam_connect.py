"""One Steam connection: Steam's website and the app's cloud, signed in together.

The accounts dock shows a single Steam row. Connecting it opens one Steam
window; when the app's cloud is not signed in yet, that window is Steam's
OpenID page, which signs both in at once. Cloud sync then needs nothing from
the player. Nothing here reaches the network or opens a window.
"""

from __future__ import annotations

import sys
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cs2cfg import cloud, cloudconfig, steamweb, webui  # noqa: E402


def _state():
    return types.SimpleNamespace(refresh=lambda *a, **k: None)


class Connecting(unittest.TestCase):
    def setUp(self):
        self.marks = {}
        patches = [
            mock.patch.object(steamweb, "window_factory", object()),
            mock.patch.object(steamweb, "mark",
                              side_effect=lambda update=None: self.marks.update(update or {}) or dict(self.marks)),
            mock.patch.object(cloudconfig, "configured", return_value=True),
            mock.patch.object(webui, "_steam_hooks"),
            mock.patch.object(webui, "_cloud_claim_later"),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def test_no_cloud_yet_opens_steams_openid_page_once(self):
        """One window signs in Steam's website and the cloud together."""
        started = {"state": "S", "verifier": "V", "url": "https://steamcommunity.com/openid/login?x"}
        with mock.patch.object(cloud, "signed_in", return_value=False), \
             mock.patch.object(cloud, "begin_login", return_value=started), \
             mock.patch.object(steamweb, "sign_in", return_value=True) as sign_in:
            out = webui._steam_connect(_state(), {})
        self.assertTrue(out["ok"])
        self.assertTrue(out["opened"])
        sign_in.assert_called_once_with(started["url"])
        webui._cloud_claim_later.assert_called_once()
        self.assertNotIn("verifier", out)

    def test_cloud_signed_in_but_no_steam_website_shows_steams_login(self):
        with mock.patch.object(cloud, "signed_in", return_value=True), \
             mock.patch.object(steamweb, "sign_in", return_value=True) as sign_in:
            self.marks["linked"] = False
            out = webui._steam_connect(_state(), {})
        self.assertTrue(out["opened"])
        sign_in.assert_called_once_with()

    def test_already_connected_opens_nothing(self):
        self.marks["linked"] = True
        with mock.patch.object(cloud, "signed_in", return_value=True), \
             mock.patch.object(steamweb, "sign_in") as sign_in:
            out = webui._steam_connect(_state(), {})
        self.assertTrue(out["ok"])
        self.assertFalse(out["opened"])
        sign_in.assert_not_called()
        self.assertTrue(out["connection"]["connected"])

    def test_a_browser_tab_says_so_in_plain_words(self):
        with mock.patch.object(steamweb, "window_factory", None):
            out = webui._steam_connect(_state(), {})
        self.assertFalse(out["ok"])
        self.assertIn("app's own window", out["error"])


class CloudWithNothingToDo(unittest.TestCase):
    def setUp(self):
        self.marks = {"linked": True}
        patches = [
            mock.patch.object(steamweb, "window_factory", object()),
            mock.patch.object(steamweb, "mark",
                              side_effect=lambda update=None: self.marks.update(update or {}) or dict(self.marks)),
            mock.patch.object(cloudconfig, "configured", return_value=True),
            mock.patch.object(webui.threading, "Thread"),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def test_steam_connected_signs_the_cloud_in_quietly_once(self):
        state = _state()
        with mock.patch.object(cloud, "signed_in", return_value=False):
            webui._cloud_quietly(state)
            webui._cloud_quietly(state)
        self.assertEqual(webui.threading.Thread.call_count, 1)

    def test_not_while_steam_is_not_connected(self):
        self.marks["linked"] = False
        with mock.patch.object(cloud, "signed_in", return_value=False):
            webui._cloud_quietly(_state())
        webui.threading.Thread.assert_not_called()

    def test_not_after_signing_out_on_purpose(self):
        self.marks["cloud_off"] = True
        with mock.patch.object(cloud, "signed_in", return_value=False):
            webui._cloud_quietly(_state())
        webui.threading.Thread.assert_not_called()

    def test_not_when_already_signed_in(self):
        with mock.patch.object(cloud, "signed_in", return_value=True):
            webui._cloud_quietly(_state())
        webui.threading.Thread.assert_not_called()


if __name__ == "__main__":
    unittest.main()


class ANewPcIsSetUpOnItsOwn(unittest.TestCase):
    """Edy: signing in on a friend's PC brings the whole setup and applies it."""

    def _state(self):
        return types.SimpleNamespace(overlay=mock.Mock(), rgb=mock.Mock(),
                                     refresh=lambda *a, **k: None)

    def test_overlay_and_lighting_settings_travel(self):
        from cs2cfg import autosync
        for key in ("overlay_enabled", "overlay_hotkey", "rgb_enabled", "rgb_brightness"):
            self.assertIn(key, autosync.SYNCED_PREFS)

    def test_a_pull_with_picture_choices_applies_for_this_pc(self):
        state = self._state()
        prefs = {"ui": {"cfg_write_ok": True, "overlay_enabled": True},
                 "accounts": {"1": {"intent": "competitive", "target_fps": 400}}}
        with mock.patch("cs2cfg.cli.load_prefs", return_value=prefs), \
             mock.patch.object(webui, "_active_account", return_value="1"), \
             mock.patch.object(webui, "_apply", return_value={"ok": True}) as apply:
            done = webui._after_pull(state, {"prefs": ["intent", "overlay_enabled"]})
        self.assertTrue(done["apply"])
        self.assertTrue(done["overlay"])
        body = apply.call_args[0][1]
        self.assertEqual(body["intent"], "competitive")
        self.assertEqual(body["account"], "1")
        state.overlay.configure.assert_called_once()

    def test_nothing_is_written_before_setup_allowed_it(self):
        prefs = {"ui": {}, "accounts": {"1": {"intent": "competitive"}}}
        with mock.patch("cs2cfg.cli.load_prefs", return_value=prefs), \
             mock.patch.object(webui, "_active_account", return_value="1"), \
             mock.patch.object(webui, "_apply") as apply:
            webui._after_pull(self._state(), {"prefs": ["intent"]})
        apply.assert_not_called()


class _Event:
    def __init__(self):
        self.handlers = []

    def __iadd__(self, fn):
        self.handlers.append(fn)
        return self


class _Win:
    """A sign-in window that walks through a list of (url, page state) steps."""

    def __init__(self, steps):
        self.steps = list(steps)
        self.events = types.SimpleNamespace(closed=_Event())
        self.shown = self.destroyed = False
        self.pressed = 0

    def _now(self):
        return self.steps[0] if len(self.steps) == 1 else self.steps.pop(0)

    def get_current_url(self):
        return self._now()[0]

    def evaluate_js(self, js):
        if "openidForm" in js:
            self.pressed += 1
            self.steps = [("https://cloud.example/callback", "")]
            return "clicked"
        return self.steps[0][1]

    def show(self):
        self.shown = True

    def destroy(self):
        self.destroyed = True


class SignInWindow(unittest.TestCase):
    def setUp(self):
        self.marks = {}
        self.hooks = []
        for p in (mock.patch.object(steamweb, "mark",
                                    side_effect=lambda u=None: self.marks.update(u or {}) or dict(self.marks)),
                  mock.patch.object(steamweb, "on_signed_in", [lambda: self.hooks.append(1)]),
                  mock.patch.object(steamweb.time, "sleep")):
            p.start()
            self.addCleanup(p.stop)

    def test_already_signed_in_connects_without_showing_anything(self):
        """The bug: a signed-in person saw their profile page and nothing happened."""
        win = _Win([("https://steamcommunity.com/login/home/?goto=my/", ""),
                    ("https://steamcommunity.com/id/me/", "in:7656")])
        steamweb._finished(win, openid=False)
        self.assertTrue(self.marks["linked"])
        self.assertEqual(self.hooks, [1])
        self.assertFalse(win.shown)
        self.assertTrue(win.destroyed)
        self.assertFalse(steamweb.signing_in)

    def test_signed_out_sees_the_login_then_it_closes_itself(self):
        win = _Win([("https://steamcommunity.com/login/home/?goto=my/", "out"),
                    ("https://steamcommunity.com/login/home/?goto=my/", "out"),
                    ("https://steamcommunity.com/id/me/", "in:7656")])
        steamweb._finished(win, openid=False)
        self.assertTrue(win.shown)
        self.assertTrue(self.marks["linked"])
        self.assertTrue(win.destroyed)

    def test_cloud_openid_signed_in_presses_sign_in_for_them(self):
        win = _Win([("https://steamcommunity.com/openid/login?x", "in:7656")])
        steamweb._finished(win, openid=True)
        self.assertEqual(win.pressed, 1)
        self.assertFalse(win.shown)
        self.assertTrue(self.marks["linked"])

    def test_closing_the_window_stops_waiting(self):
        win = _Win([("https://steamcommunity.com/login/home/?goto=my/", "out")])
        orig = win.show

        def show_then_close():
            orig()
            for fn in win.events.closed.handlers:
                fn()
        win.show = show_then_close
        steamweb._finished(win, openid=False)
        self.assertNotIn("linked", self.marks)
        self.assertFalse(steamweb.signing_in)

    def test_connect_again_after_closing_the_window_opens_a_new_one(self):
        state = _state()
        state._steam_login = {"url": "old"}
        with mock.patch.object(steamweb, "window_factory", object()), \
             mock.patch.object(steamweb, "signing_in", False), \
             mock.patch.object(cloudconfig, "configured", return_value=False), \
             mock.patch.object(webui, "_steam_hooks"), \
             mock.patch.object(steamweb, "sign_in", return_value=True) as sign_in:
            out = webui._steam_connect(state, {})
        self.assertTrue(out["opened"])
        sign_in.assert_called_once_with()
