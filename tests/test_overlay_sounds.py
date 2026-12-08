"""Overlay sound effects: browser-side synth check and settings."""
import shutil
import subprocess
import unittest
from pathlib import Path

from cs2cfg.overlay import settings


class OverlaySounds(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "optional Node runtime for browser-script checks")
    def test_synth(self):
        result = subprocess.run([shutil.which("node"), "tests/overlay_sounds_harness.js"],
                                cwd=Path(__file__).resolve().parents[1], capture_output=True,
                                text=True, encoding="utf-8", timeout=15)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_settings(self):
        out = settings.read()
        self.assertTrue(out["overlay_sounds"])
        self.assertEqual(out["overlay_sound_volume"], 40)
        self.assertEqual(settings.read({"overlay_sound_volume": 75})["overlay_sound_volume"], 75)
        self.assertEqual(settings.read({"overlay_sound_volume": 300})["overlay_sound_volume"], 40)
        self.assertEqual(settings.read({"overlay_sound_volume": True})["overlay_sound_volume"], 40)
        with self.assertRaises(ValueError):
            settings.read({"overlay_sound_volume": -1}, strict=True)


if __name__ == "__main__":
    unittest.main()
