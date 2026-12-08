# Aim match GUI previews

Dark (Violet) and Daylight captures of the production panel, at 1440 px and
860 px browser widths. The screenshots crop to the panel. Readings are offline
fixtures: 2560 × 1440 screen, 1500 × 1440 game, stretched, 800 DPI, sensitivity 1.
These are UI previews, not verification of this PC's live game or mouse.

Regenerate and check the actual markup, CSS, icons and handlers:

```powershell
node tools/check_aimmatch.cjs
```

The check uses headless Chrome and canned replies to the existing API. It covers
all 10 themes at 860, 1100 and 1440 px, live edits, input focus, invalid values,
out-of-order reads, both saves, reset, missing config/readings, errors and reduced
motion. `CHROME_PATH` overrides the browser path; `CS2CFG_TEST_PREVIEWS` overrides
the screenshot folder. Browser profiles and fixture pages stay in OS temp.

Backend verification still needed on a PC with Python:

```powershell
python -m unittest discover -s tests -p test_aimmatch.py
```
