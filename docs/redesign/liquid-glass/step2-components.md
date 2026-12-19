# Prism build step 2

Complete locally on `codex/liquid-glass`, base/unchanged HEAD `dccb94f8320a32c846107e19eed815866e2fe035`.
No staging, commit or publication. Steps 3–7 are not implemented in this batch.

## Changes

- `cs2cfg/web/assets/prism/components.css`: shared glass materials for buttons, fields, selects, ranges, checkboxes, switches, panels, cards, segments, chips and floating surfaces. Blur/saturation, specular edge, inner shadow and pointer light use the existing ten theme palettes. The Pro palette also gets the material. Text is never blurred.
- `components.js`: material discovery for existing and newly rendered feature surfaces; one delegated pointer light. Coordinates are registered non-inherited CSS properties, cached on pointer entry and written to one element in one requested frame. No layout read in pointermove, polling or idle frame loop. Existing control elements and handlers are retained.
- `icons.js`, `tooltips.js`, `index.html`, `workbench.js`: original SVG replacements for screen/sync emojis and legacy icon glyphs; theme colours, plain explanations, delayed hover, keyboard focus, Escape dismissal and title/ARIA restoration. Standalone icons get a focus target; controls keep one target. Illustrations and charts are excluded from icon detection. Rich buttons search past their large illustration to their actual icon.
- `index.html`: unchanged live numbers, arc targets, launch labels and sync labels no longer restart tweens or replace identical text. Decorative idle loops are static. The game-screen script is outside the external workbench script tag and starts after the first-run gate. Open server regions stay usable after a short-height resize.
- `tools/prism_build_capture.cjs` now loads the material/icon code and writes `step2-shell-*` artifacts. New `tools/prism_components_capture.cjs` runs the full production page against a synthetic local HTTP API, without the user's service or settings.

No new asset folder was added. `cs2cfg.spec` already includes `assets/prism/*`.
Python backend and Python tests are unchanged. Earlier concept previews, pre-existing brief edits and other task notes were preserved. Generated regression images outside this step were restored to HEAD; original step-1 captures were re-rendered from HEAD to preserve their historical appearance.

## Final checks

18 final runs passed, 0 failed, across 17 distinct harnesses: **5,232 checks**, plus the first-run full-page gate.

| Harness | Passed |
| --- | ---: |
| check_workbench | 33 |
| check_home_launcher | 204 |
| check_faceit_dashboard (Stats alias) | 81 |
| check_stats_merge | 81 |
| check_graphics_workspace | 61 |
| check_inventory_workspace | 11 |
| check_keyboard_workspace | 2,868 |
| check_fixit_toolbox | 97 |
| check_setup_wizard | 209 + full-page gate |
| check_aimmatch | 343 |
| check_apps_tiles | 108 |
| check_config_files | 73 |
| check_connection_startup | 8 |
| check_goxlr_sound | 105 |
| check_server_ping_widget | 535 |
| prism_build_capture | 88 |
| prism_components_capture, final validation | 319 |
| prism_components_capture, capture supplement | 8 |

Seven JS files and all six inline script bodies compile. The recursive scan of 58 web HTML/JS/CSS/SVG files found **0 emoji matches**, including decoded Unicode escapes and numeric HTML entities. `git diff --check` passes.

The component matrix checks all twelve original tabs in all ten themes, every visible native control/material, viewport fit, dynamic dialogs, icon focus explanations, delayed themed hover, pointer-frame coalescing without layout reads, press/release interruption and reduced motion. The shell also checks ten themes at 760/1100/1440 widths, original deep links, guards and preference failures.

Final 1.2-second settled traces for Play, Stats and Advanced each record **0 Layout / 0 Paint / 0 running animations**, including forced unchanged live/sync reads during the trace. Real changing measurements still update. These are headless Chromium fixture measurements, not a native WebView/GPU or live-CS2 frame-rate claim.

## Captures

`build/step2-<screen>-{dark,day}.png`: **112 full-page PNGs**, each 1440×900 at device scale 2 (2880×1800). Coverage includes Play, Stats, Inventory, All Skins, every Advanced segment, NVIDIA, every gear segment, scrolled details, sync comparison, accounts, server regions, update/unsaved/item/match/setup dialogs, Discord settings, tooltip and pressed-button states.

`build/step2-shell-*`: twelve supplemental shell/tooltip/spring captures, including the cropped frame strip. Seven `step2-review-*.jpg` sheets cover all full-page captures. All 112 PNGs were decoded, dimension-checked and visually inspected via those sheets, with larger reviews of the main views and corrected NVIDIA/sync/skins states.

Evidence: `build/step2-checks.json`, `step2-shell-checks.json`, `step2-supplement-checks.json`, `step2-regressions.json`, `step2-emoji-audit.json`. Final validation reran without taking screenshots after the polling fixes; the 112 rendered PNGs and six refreshed supplemental captures are listed separately in the report. Final source hashes are recorded. Capture API values and item drawings are synthetic; no real preferences, configs, drivers or accounts were changed.

Reproduce: `node tools/prism_components_capture.cjs`. Set `PRISM_NO_CAPTURE=1` for validation only, or `PRISM_PATCH_CAPTURE=1` to refresh the six NVIDIA/sync/skins images. No npm packages or Python browser module are required. Build artifacts are already ignored locally; explicitly include them if wanted in Claude's local commit.

## Motion review

| Before | After | Why |
| --- | --- | --- |
| Material transition overrode instant shell/keyboard placement | Bubble and keyboard paths explicitly bypass transitions | Preserve interruption and immediate keyboard response |
| Material shadow removed keyboard bind-state underglow | Neutral glass caps retain the existing state-coloured shadows | Keep binds distinguishable |
| Repeated unchanged samples restarted 850 ms tweens/text writes | Equal-value/text/attribute guards | No decorative work or painting at rest |
| First illustration masked a rich button's icon tooltip | Search for the first eligible icon | Hover and keyboard explanations agree |
| Idle rainbow/hand/sheen loops | Static themed art; demand-driven light and press feedback | Idle stays still |

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Pressed button | Lead/feedback | Pointer press | 100 ms | Scale to .97 | One surface |
| Released button | Lead/feedback | Release/cancel | 160 ms | Scale to 1 | Interrupts current transition |
| Tooltip | Lead/explanation | After 220 ms hover delay | 125 ms enter / 100 ms exit | Opacity + scale .97→1 from trigger | One surface; neighbours/focus instant |
| Switch thumb | Lead/state | Change | 160 ms | Translate | Native checked state remains authoritative |
| Pointer light | Decoration | Pointer move | One rAF per event batch | Local gradient coordinates | No text/content motion |

Curves reuse `--ease-out` (`cubic-bezier(.23,1,.32,1)`). Reduced motion removes travel/press/light movement while keeping state and opacity. Text, menus and card contents do not receive additional staggered entrances. No transition:all or new layout animation is introduced.

Verdict: **Approve** for this step. Remaining feel check is the owner's native Windows/WebView and live-game brightness/GPU review. Claude next: review the finished diff, run the Python suite, then make the local step-2 commit. Existing Claude-session delivery is local/unacknowledged; no background monitoring or publication is running.
