# Aim match GUI previews

Dark (Violet) and Daylight captures of the production panel, at 1440 px and
860 px browser widths. The screenshots crop to the panel. Readings are offline
fixtures: 2560 × 1440 screen, 1500 × 1440 game, stretched, 800 DPI, sensitivity 1.
These are UI previews, not verification of this PC's live game or mouse.

Round 2 (Dec 9) adds real-size stretch/black-bars motion, three synchronized
aim previews, animated meter fills, input tips, four illustrated explanations,
and exact save count-up/check feedback. Loops pause out of view. Reduced motion
shows the finished picture, meter and aim travel immediately.

| Preview | Files |
| --- | --- |
| Dark | [1440](dark-1440.png), [860](dark-860.png) |
| Daylight | [1440](daylight-1440.png), [860](daylight-860.png) |
| How it works + keyboard-focused tip | [Dark 1440](dark-1440-how-it-works.png), [Daylight 860](daylight-860-how-it-works.png) |
| Motion | [Dark 1440 WebM](dark-1440-motion.webm), about 10 seconds: stretch/aim loop, Black bars, Fill, then Use this |

Still captures freeze a full-stretch/peak-travel frame for a clear comparison.
The WebM records actual Chrome screencast frames with its canvas/MediaRecorder
encoder; no external video tool is needed. Its frame rate depends on the host.

Regenerate and check the actual markup, CSS, icons and handlers:

```powershell
node tools/check_aimmatch.cjs
```

The check uses headless Chrome and canned replies to the existing API. It covers
all 10 themes at 860, 1100 and 1440 px, live edits, input focus, invalid values,
out-of-order reads, both saves, reset, missing config/readings, errors and reduced
motion. Round 2's latest run passed **300 checks**, including real animation
geometry, captions, mouse/keyboard tips, disclosure toggles, exact saved numbers,
offscreen pause/resume, reduced-motion final states and WebM decoding. The two
video checks are skipped if Chrome has no canvas recorder.

`CHROME_PATH` overrides the browser path; `CS2CFG_TEST_PREVIEWS` overrides
the screenshot folder. Browser profiles and fixture pages stay in OS temp.
The decoded-video contact sheet also stays in temp for visual review.

Backend verification still needed on a PC with Python:

```powershell
python -m unittest discover -s tests -p test_aimmatch.py
```
