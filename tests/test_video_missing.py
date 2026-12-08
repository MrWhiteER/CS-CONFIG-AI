import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cs2cfg import steam


def _user(root: Path, account: str = "244173392") -> steam.SteamUser:
    path = root / "userdata" / account
    (path / "730").mkdir(parents=True)
    return steam.SteamUser(account_id=account, path=path)


class MissingVideoCfg(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_write_creates_missing_file(self):
        user = _user(self.base / "fresh")
        with mock.patch.object(steam, "cs2_running", return_value=False), \
             mock.patch.object(steam, "_steam_root_candidates", return_value=[self.base / "fresh"]), \
             mock.patch("cs2cfg.pcstate.note"):
            diff = steam.write_video_cfg(user, {"setting.fullscreen": 0})
        self.assertEqual(diff, {"setting.fullscreen": (None, "0")})
        self.assertEqual(steam.read_video_cfg(user)["setting.fullscreen"], "0")

    def test_copies_from_other_steam_install(self):
        fresh, old = self.base / "fresh", self.base / "old"
        user = _user(fresh)
        old_user = _user(old)
        old_user.video_cfg.parent.mkdir(parents=True)
        old_user.video_cfg.write_text('"video.cfg"\n{\n\t"setting.mat_vsync"\t\t"0"\n}\n', encoding="utf-8")
        with mock.patch.object(steam, "_steam_root_candidates", return_value=[fresh, old]):
            self.assertTrue(steam.ensure_video_cfg(user).startswith("copied"))
        self.assertEqual(steam.read_video_cfg(user)["setting.mat_vsync"], "0")

    def test_root_with_cs2_data_wins(self):
        fresh, old = self.base / "fresh", self.base / "old"
        (fresh / "userdata" / "1").mkdir(parents=True)   # signed in, never ran CS2
        u = _user(old)
        u.video_cfg.parent.mkdir(parents=True)
        u.video_cfg.write_text('"video.cfg"\n{\n}\n', encoding="utf-8")
        with mock.patch.object(steam, "_steam_root_candidates", return_value=[fresh, old]):
            self.assertEqual(steam.find_steam_root(), old)

    def test_registry_root_with_cs2_kept(self):
        fresh, old = self.base / "fresh", self.base / "old"
        _user(fresh)                                     # CS2 data, no video file yet
        u = _user(old)
        u.video_cfg.parent.mkdir(parents=True)
        u.video_cfg.write_text('"video.cfg"\n{\n}\n', encoding="utf-8")
        with mock.patch.object(steam, "_steam_root_candidates", return_value=[fresh, old]):
            self.assertEqual(steam.find_steam_root(), fresh)


if __name__ == "__main__":
    unittest.main()
