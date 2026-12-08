# Aim match GUI previews

Dark (Violet) and Daylight captures of the production panel, at 1440 px and
860 px browser widths. The screenshots crop to the panel. Readings are offline
fixtures: 2560 × 1440 screen, 1500 × 1440 game, stretched, 800 DPI, sensitivity 1.
These are UI previews, not verification of this PC's live game or mouse.

Round 2 part B (Dec 9) adds 13 original transparent 2x PNGs, short picture-led
captions and tips, a first-view panel/card entrance wave, staggered step pictures,
stretch/mouse/arrow/aim loops, hover lift/nudge, count-up on changed readings,
meter fill on every reply, and a drawn save check. IntersectionObserver pauses
offscreen loops; document visibility pauses all loops. Reduced motion keeps only
gentle opacity fades and shows exact numbers and final picture/travel states.

| Preview | Files |
| --- | --- |
| Dark | [1440](dark-1440.png), [860](dark-860.png) |
| Daylight | [1440](daylight-1440.png), [860](daylight-860.png) |
| How it works + keyboard-focused tip | [Dark 1440](dark-1440-how-it-works.png), [Daylight 860](daylight-860-how-it-works.png) |
| Motion | [Dark 1440 WebM](dark-1440-motion.webm), about 13 seconds: entrance, loops, How it works, Black bars, Fill, save/count-up/check |

Still captures freeze a full-stretch/peak-travel frame for a clear comparison.
The WebM records actual Chrome screencast frames with its canvas/MediaRecorder
encoder; no external video tool is needed. Its frame rate depends on the host.

Regenerate the original art, then check the actual markup, CSS, icons and handlers:

```powershell
node tools/render_aimmatch_pngs.cjs
node tools/check_aimmatch.cjs
```

The check uses headless Chrome and canned replies to the existing API. It covers
all 10 themes at 860, 1100 and 1440 px, live edits, input focus, invalid values,
out-of-order reads, both saves, reset, missing config/readings, errors and reduced
motion. Round 2 part B's latest run passed **343 checks**, including transparent
PNG pixels, 2x dimensions/alt text in every theme/width, nonuniform entrance and
step timing, interrupted disclosure, hover lift, live value counting, every-reply
meter fill, scroll-offscreen/tab-hidden pause, reduced-motion properties, exact
saved numbers and WebM decoding. Static guards reject transition: all and
scale(0) entrances and verify packaging. Video checks skip only when Chrome has
no canvas recorder.

All illustrations live in `cs2cfg/web/assets/aimmatch/` and are already covered
by the `cs2cfg.spec` folder glob. Logical diagram size is 160 × 112, rendered
320 × 224; the scene is 320 × 240, and source/crosshair icons are 80 × 80.
They are rendered from original SVG descriptions into a transparent canvas,
using mid-tone blue-grey outlines with amber/teal travel cues for both themes.

| PNG | Picture |
| --- | --- |
| `game-frame.png` | Original 4:3 game picture on a wide display |
| `stretched-screen.png` | Picture stretched to a 16:9 screen |
| `black-bars.png` | Game picture with side bars |
| `mouse-move.png` | Same mouse move in both directions |
| `aim-overshoot.png` | Left-right aim past the target |
| `aim-even.png` | Both directions land evenly |
| `game-scene.png` | Scene inside the real-size stretch preview |
| `crosshair.png` | Moving targets in the three live aim previews |
| `source-windows.png` | Screen / Windows reading |
| `source-game.png` | Running game reading |
| `source-video.png` | Video settings reading |
| `source-nvidia.png` | NVIDIA picture-fit reading |
| `source-mouse.png` | Mouse / DPI reading |

`CHROME_PATH` overrides the browser path; `CS2CFG_TEST_PREVIEWS` overrides
the screenshot folder. Browser profiles and fixture pages stay in OS temp.
The decoded-video contact sheet also stays in temp for visual review. The video
fixture adds scroll room beneath the panel to hold its crop steady while opening
the steps; this changes no production markup or scrolling behavior.

Backend verification still needed on a PC with Python:

```powershell
python -m unittest discover -s tests -p test_aimmatch.py
```
