# Prism step 9: shared header spacing

Complete locally and uncommitted on `codex/liquid-glass`, unchanged HEAD `a181d5f5e3109a8761825975a7b89d179887261d` (Claude's step-8 commit). No staging, commits or publication. Claude owns the Python suite and local commit.

## Cause and change

The shell still reserved the old two-row header's absolute positions: Play/gear stage `top:144px`, Stats/Advanced `239px`, graphics/scripts `284px`, context `136px`. The new single header ended at 115px in the 1440px baseline, while Play began at 163px: **48px of empty space**. Neither the panel nor the scrollport had top padding or a hidden in-flow row.

`assets/prism/shell.css` now lays out the header, optional context and content as a flex column with one **20px section gap**. Hidden context and tool rows use their existing hidden state and occupy no space. `assets/prism/header.css` keeps the 80px toolbar in this flow and transfers its responsive outer insets to the frame padding. The obsolete stage/context offsets are removed; there is no negative-margin correction.

At 1440px, the header remains at y35–115 and Play starts at **y135**. The content scrollport still ends at **y785**; the bottom navigation reservation remains 96px. The toolbar, context and bottom navigation remain outside the content scrollport. Existing nested editor scroll behavior and every legacy deep link remain intact. No HTML, feature handler, backend, preference, asset directory or packaging change.

## Validation

Final results: **24 behavioral Node harnesses passed / 0 failed** (all 23 earlier harnesses plus the new gap harness). The new matrix passes **6,863 checks**, including 853 measured layout states, all ten themes at 760/1100/1440, every legacy workspace, NVIDIA, all gear subsections, tooltip hover/focus, scrolling and reduced motion. Four settled 1.2 s Play/Stats/Advanced/gear traces each record **0 Layout, 0 Paint, 0 running animations**; no production browser errors.

Source checks pass: **69 decoded web sources, zero emojis; 39 JavaScript files and six inline bodies compile**. Production changes are confined to the two CSS files; all HTML, handlers, backend and packaging remain intact. `git diff --check` passes. The regression runner preserved and restored its 30 generated tracked PNG/WebM files to task-start bytes. Python application tests are deliberately left to Claude.

Reproduction commands:

```powershell
node tools/prism_gap_regressions.cjs
node tools/check_prism_gap.cjs
$env:PRISM_GAP_GEAR_CAPTURE='1'
node tools/check_prism_gap.cjs
Remove-Item Env:PRISM_GAP_GEAR_CAPTURE
& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_gap_review.py
node tools/prism_gap_audit.cjs
git diff --check
```

The gap harness uses the full production page and original handlers against synthetic HTTP replies. It exercises all original workspaces, NVIDIA and every gear subsection, all ten themes and 760/1100/1440 widths, shared spacing, overflow/clipping, fixed navigation while scrolling, hover/focus glass explanations, reduced motion and settled idle traces. It never launches a game or writes real user settings. The regression runner runs every earlier `check_*.cjs`, the Prism shell and full-page component harness sequentially, preserving task-start tracked render artifacts.

The first new hover probe targeted the centre of Play's text label rather than its icon. Its hit-test diagnostic confirmed that distinction; the probe now targets the drawn icon, retaining the original tooltip assertions. Production tooltip behavior is unchanged.

Visual review also caught gear subsection captures stopping above their actual content. The capture helper now scrolls to the settings segment strip after measuring the unchanged top-of-page geometry; separate gear overview/scrolled screenshots remain. The **30/30 capture-supplement checks pass**. Its visibility check respects the browser's scroll limit on short sections, rather than requiring excess blank scroll space. Only capture/test code changed during verification; no original feature assertions or selectors were relaxed.

## Motion review

| Before | After | Why |
| --- | --- | --- |
| Absolute reservations for the former header rows | Static header/context/content flow with a shared section gap | Remove the spacing cause without animated layout properties or corrective transforms. |

No new motion is justified for a static spacing correction. Existing entrances, interruptible bubbles, tooltip motion and reduced-motion handling are unchanged. The header/context are static supports; existing view content remains the lead. No new timing, layers or polling. **Review decision: Approve.** Native Windows/WebView/GPU feel remains owner verification; headless/GPU-disabled traces do not establish native frame pacing.

## Artifacts and handoff

**68 PNGs fully decoded, dimension-checked and visually reviewed**, with 13 contact sheets. Captures and JSON evidence live in `docs/redesign/liquid-glass/build/step9-*`. Full screenshots are **1440×900 at deviceScaleFactor 2** (2880×1800 PNG). Before/after Play crops are 1440×480 at 2x. The build directory has an existing local ignore: Claude must explicitly include the desired step-9 artifacts when making the local commit.

| Capture | Dark | Day |
| --- | --- | --- |
| Play before/after crops | [Comparison](build/step9-review-gap-dark-sheet.png) | [Comparison](build/step9-review-gap-day-sheet.png) |
| Play | [PNG](build/step9-play-dark.png) | [PNG](build/step9-play-day.png) |
| Stats | [PNG](build/step9-stats-dark.png) | [PNG](build/step9-stats-day.png) |
| Advanced | [PNG](build/step9-advanced-dark.png) | [PNG](build/step9-advanced-day.png) |
| Gear | [PNG](build/step9-gear-dark.png) | [PNG](build/step9-gear-day.png) |

Every other original workspace and NVIDIA has a matching `step9-<screen>-<dark|day>.png` pair; every gear subsection has `step9-gear-<section>-<dark|day>.png`. The four main workspaces also have `-scrolled-` pairs, plus a tooltip pair. `step9-manifest.json` records the exact branch/HEAD, reviewed source hashes and every capture's dimensions/hash; `step9-checks.json`, `step9-regressions.json`, `step9-gear-capture-checks.json` and `step9-decoded.json` hold the check/review evidence.

Production files: `cs2cfg/web/assets/prism/shell.css`, `header.css`. Validation files: `tools/check_prism_gap.cjs`, `prism_gap_checks.cjs`, `prism_gap_regressions.cjs`, `prism_gap_review.py`, `prism_gap_audit.cjs`, plus the step-9 dispatch in `prism_components_capture.cjs`. Coordination: this report, `docs/STATUS.md`, `docs/AGENT_UPDATES.md`.

Delivery to the owner's existing Claude session remains local/unacknowledged until that session reads the log. The exposed Claude tools are stateless and do not identify the existing session. No background monitoring is running.

No known step-9 break or unfinished implementation remains. Next: Claude reviews the diff/report, runs the Python suite and makes the local commit; Edy verifies native WebView/CS2 acceptance. Stop after step 9. No publication is authorized.
