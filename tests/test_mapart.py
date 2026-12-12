"""Map pictures cut out of CS2's own files (cs2cfg.mapart)."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import urllib.error  # noqa: F401  (mapart.urllib.error)

from cs2cfg import mapart

PNG = b"\x89PNG\r\n\x1a\n" + b"pixels" + b"IEND\xaeB`\x82"


class Pictures(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.vpk = self.tmp / "pak01_dir.vpk"
        self.vpk.write_bytes(b"x")
        self.index = {mapart.FOLDER + "360p/de_dust2_png.vtex_c": "dust2",
                      mapart.FOLDER + "720p/de_mirage_png.vtex_c": "mirage"}

    def _picture(self, map_id):
        with mock.patch.object(mapart.vpk, "read_index", return_value=self.index), \
             mock.patch.object(mapart.vpk, "read_file", return_value=b"RED2" + b"\0" * 2096 + PNG):
            return mapart.picture(self.vpk, self.tmp / "data", map_id)

    def test_cut_from_the_compiled_texture(self):
        self.assertEqual(mapart.cut_png(b"RED2header" + PNG + b"tail"), PNG)
        self.assertIsNone(mapart.cut_png(b"RED2 no picture"))

    def test_picture_by_any_spelling(self):
        out = self._picture("de_dustii")
        self.assertEqual(out.name, "de_dust2.png")
        self.assertEqual(out.read_bytes(), PNG)
        self.assertEqual(self._picture("de_mirage").name, "de_mirage.png")

    def test_loading_screen_picture_beats_the_thumbnail(self):
        self.index[mapart.FOLDER + "720p/de_dust2_png.vtex_c"] = "dust2-720"
        with mock.patch.object(mapart.vpk, "read_index", return_value=self.index), \
             mock.patch.object(mapart.vpk, "read_file", return_value=PNG) as read:
            mapart.picture(self.vpk, self.tmp / "data", "de_dust2")
        read.assert_called_once_with(self.vpk, "dust2-720")

    def test_unknown_or_unsafe_ids(self):
        self.assertIsNone(self._picture("de_nothere"))
        self.assertIsNone(self._picture("../../secret"))

    def test_no_cs2_on_this_pc(self):
        self.assertIsNone(mapart.picture(None, self.tmp / "data", "de_dust2"))


class OnlinePictures(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def _answer(self, body):
        answer = mock.MagicMock()
        answer.__enter__.return_value.read.return_value = body
        return answer

    def test_fetched_once_then_kept(self):
        with mock.patch.object(mapart.urllib.request, "urlopen", return_value=self._answer(PNG)) as get:
            out = mapart.online_picture(self.tmp, "Mirage")
            again = mapart.online_picture(self.tmp, "de_mirage")
        self.assertEqual(out.read_bytes(), PNG)
        self.assertEqual(again, out)
        self.assertEqual(get.call_count, 1)
        self.assertTrue(get.call_args[0][0].full_url.endswith("/cs2/de_mirage.png"))

    def test_jpeg_named_png_is_kept(self):
        jpeg = b"\xff\xd8\xff\xe0" + b"jpeg"
        with mock.patch.object(mapart.urllib.request, "urlopen", return_value=self._answer(jpeg)):
            out = mapart.online_picture(self.tmp, "de_dust2")
        self.assertEqual(mapart.content_type(out.read_bytes()), "image/jpeg")
        self.assertEqual(mapart.content_type(b"RIFF\0\0\0\0WEBPVP8 "), "image/webp")

    def test_not_a_picture_or_unsafe(self):
        with mock.patch.object(mapart.urllib.request, "urlopen", return_value=self._answer(b"<html>")):
            self.assertIsNone(mapart.online_picture(self.tmp, "de_mirage"))
        self.assertIsNone(mapart.online_picture(self.tmp, "../../x"))

    def test_missing_map_not_asked_again_today(self):
        gone = mapart.urllib.error.HTTPError("u", 404, "nf", {}, None)
        with mock.patch.object(mapart.urllib.request, "urlopen", side_effect=gone) as get:
            self.assertIsNone(mapart.online_picture(self.tmp, "de_nothere"))
            self.assertIsNone(mapart.online_picture(self.tmp, "de_nothere"))
        self.assertEqual(get.call_count, 2)   # both sets asked once, not again


class Logos(unittest.TestCase):
    def test_logo_from_cs2_then_online(self):
        tmp = Path(tempfile.mkdtemp())
        vpk_path = tmp / "pak01_dir.vpk"
        vpk_path.write_bytes(b"x")
        index = {mapart.LOGO_FOLDER + "map_icon_de_mirage.vsvg_c": "m"}
        with mock.patch.object(mapart.vpk, "read_index", return_value=index), \
             mock.patch.object(mapart.vpk, "read_file", return_value=b"RED2<svg viewBox='0 0 1 1'></svg>"):
            out = mapart.logo(vpk_path, tmp / "data", "Mirage")
            self.assertIsNone(mapart.logo(vpk_path, tmp / "data", "de_nothere"))
        self.assertEqual(mapart.content_type(out.read_bytes()), "image/svg+xml")
        self.assertIsNone(mapart.logo(None, tmp / "other", "de_mirage"))
        answer = mock.MagicMock()
        answer.__enter__.return_value.read.return_value = PNG
        with mock.patch.object(mapart.urllib.request, "urlopen", return_value=answer) as get:
            self.assertEqual(mapart.online_logo(tmp / "other", "de_mirage").read_bytes(), PNG)
        self.assertTrue(get.call_args[0][0].full_url.endswith("/images/de_mirage.png"))

    def test_downloaded_svg_is_refused(self):
        answer = mock.MagicMock()
        answer.__enter__.return_value.read.return_value = b"<svg onload='x'></svg>"
        with mock.patch.object(mapart.urllib.request, "urlopen", return_value=answer):
            self.assertIsNone(mapart.online_logo(Path(tempfile.mkdtemp()), "de_mirage"))


class ModeIcons(unittest.TestCase):
    def test_game_icon_for_a_plain_mode_name(self):
        tmp = Path(tempfile.mkdtemp())
        vpk_path = tmp / "pak01_dir.vpk"
        vpk_path.write_bytes(b"x")
        index = {mapart.ICON_FOLDER + "scrimcomp2v2.vsvg_c": "w"}
        svg = b'<svg viewBox="0 0 32 32"><path d="M0 0h1"/></svg>'
        with mock.patch.object(mapart.vpk, "read_index", return_value=index), \
             mock.patch.object(mapart.vpk, "read_file", return_value=b"RED2..." + svg + b"\0tail"):
            out = mapart.mode_icon(vpk_path, tmp / "data", "scrimcomp2v2")
            self.assertEqual(out.read_bytes(), svg.replace(b"<svg", b'<svg xmlns="http://www.w3.org/2000/svg"'))
            self.assertIsNone(mapart.mode_icon(vpk_path, tmp / "data", "something else"))
        self.assertIsNone(mapart.mode_icon(None, tmp / "other", "Premier"))


if __name__ == "__main__":
    unittest.main()
