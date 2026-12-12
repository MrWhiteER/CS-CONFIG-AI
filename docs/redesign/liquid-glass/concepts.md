# Liquid glass concepts — Process step 1

Three real Chromium renders of `cs2cfg/web/index.html`, at **1440 × 900, deviceScaleFactor 2**. Each direction has Play in Simple mode, Stats, and Advanced in dark/daylight, plus a six-frame bubble strip. Data is explicitly illustrative, including hardware and FACEIT figures.

| Direction | Shape and layout | Tradeoff |
| --- | --- | --- |
| **Tide — recommended** | Sea glass, centered floating Play/Stats capsule, wide launch scene, separate setup and live gauges. Daylight becomes pale blue glass. | Clearest launch hierarchy and most room for reading Stats. |
| **Prism** | Warm smoked glass inside a rounded frame; bottom navigation island; launch and setup side by side, instruments across the width. Daylight becomes warm porcelain. | More enclosed and tactile; the bottom island leaves less vertical room for tools. |
| **Lens** | Plum glass, narrow vertical Play/Stats rail, launch beside instruments, a single horizontal setup bar. Daylight becomes lavender glass. | Best for people who prefer a permanent tool rail; setup choices are denser. |

**Pick Tide.** It makes the two-tab structure obvious, gives Play the strongest focus, and keeps the glass legible in daylight. Its horizontal layout also leaves space for the later three-part setup feedback without crowding the controls.

All concepts retain the original 12 `data-tab` targets and panels. Simple exposes only Play, Stats, and the gear. Advanced adds one group containing CS2, Graphics, Controls, Scripts (with Builder), Files, and Fix It. Stats groups Stats, Inventory, and All Skins. The gear previews mode and sound controls.

## Preview files

All paths below are relative to this directory. Full-screen PNGs are 2880 × 1800 pixels; strips are 2880 × 660. Each strip contains real animation samples at 0, 80, 160, 260, 380, and 500 ms.

| Concept | Play | Stats | Advanced | Bubble |
| --- | --- | --- | --- | --- |
| Tide | [dark](preview/tide-play-dark.png) · [day](preview/tide-play-day.png) | [dark](preview/tide-stats-dark.png) · [day](preview/tide-stats-day.png) | [dark](preview/tide-advanced-dark.png) · [day](preview/tide-advanced-day.png) | [strip](preview/tide-bubble-strip.png) |
| Prism | [dark](preview/prism-play-dark.png) · [day](preview/prism-play-day.png) | [dark](preview/prism-stats-dark.png) · [day](preview/prism-stats-day.png) | [dark](preview/prism-advanced-dark.png) · [day](preview/prism-advanced-day.png) | [strip](preview/prism-bubble-strip.png) |
| Lens | [dark](preview/lens-play-dark.png) · [day](preview/lens-play-day.png) | [dark](preview/lens-stats-dark.png) · [day](preview/lens-stats-day.png) | [dark](preview/lens-advanced-dark.png) · [day](preview/lens-advanced-day.png) | [strip](preview/lens-bubble-strip.png) |

## Reproduce / scope

`python tools/liquid_glass_capture.py` starts a read-only preview server on **8823** and captures through Python Playwright with installed Edge/Chrome. Install Playwright if needed. To explore, use `python tools/liquid_glass_capture.py --serve`, then open `http://127.0.0.1:8823/?concept=tide` (also `prism` / `lens`, `screen=stats|advanced`, `theme=day`). Stop the server when finished.

The sandbox denied the advertised Python executable. Captures were instead made with the working Odoo Python running `--serve` and **`node tools/liquid_glass_capture.cjs`**, using Chromium's native DevTools protocol and no npm packages. The Python Playwright capture branch is supplied but could not be executed here; no owner capture step is required for the delivered PNGs.

The server reads the real index, retaining its DOM, theme CSS, assets, and Stats renderer; it substitutes the repository's Stats fixtures for live boot scripts and layers the concept CSS/JS from `concepts/`. No flattened mockup or generated app screenshot is used. Production HTML, JS, assets, Python, and user settings are unchanged. Setup, sounds, mini-scenes and tool editing are concept demonstrations; production wiring, final original scenes/character rig, sound design and the rebuild wait for the owner's choice. Nothing committed or published.

Motion implementation, timeline, review findings and verification limits: [motion-review.md](motion-review.md). Machine-readable checks and idle traces: [capture-report.json](preview/capture-report.json).
