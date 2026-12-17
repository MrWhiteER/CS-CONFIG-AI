# Prism step 5: animation

Step 5 is prepared locally in `C:/Users/EDGAR/Documents/CLAUDE/cs2-liquid-glass`, branch `codex/liquid-glass`, base `6591b7a28e4dcb36210a28e4b276cc32c776c462`. No staging, commit or publication. Steps 6 and 7 are untouched. Backend and `workbench.js` are unchanged.

Production changes are in `assets/prism/motion.css` and `motion.js`, with the stylesheet/script and live-value hooks in `index.html`, shared segment positioning in `shell.js`, focus/scroll tooltip handling in `tooltips.js`, and removal of the old hardware animation in `assets/hardware/icons.css`. The Controls ring loop is removed from `index.html`. No asset directory was added; the existing `assets/prism/*` entry in `cs2cfg.spec` packages both new assets.

Motion serves feedback, spatial continuity and state changes. First tool loads use a short overlapping wave; repeated visits use one smaller entrance. Containers and their children do not enter twice. Icons lean on fine-pointer hover, squish on press, and hold a static selected position. Buttons press in 160 ms and release in 100 ms. Existing segment thumbs now use the same interruptible, velocity-preserving transform spring as the Prism dock. Dialogs enter from .97 scale; anchored surfaces use their trigger position. Toasts use CSS transitions that retarget on updates and dismissal. Busy indicators run only during work. Existing Aim Match explanations run once on intentional pointer interest, pause offscreen and stop under reduced motion.

The policy activates with its controller. Isolated feature harnesses retain their original lifecycle; the shell and full-production harnesses load the new controller and verify the complete shipping page. No original feature assertion was removed or relaxed. Legacy paint/layout transitions are superseded only in production. Sensor readings display the actual sample once, without intermediate text, arc-stroke or glow repainting. The existing profile picker hands only transform/opacity to WAAPI, uses the shared curve and stays within 260 ms.

Keyboard actions settle immediately and keep focus explanations. Reduced motion collapses entrances to simultaneous 125 ms fades, removes movement/delays, and stops explanations/spinners. Detached, hidden and offscreen surfaces release their effects. There is no idle animation scheduler or permanent `will-change` layer.

The choreography reviewed against `animate`, `choreograph`, `animation-performance` and `review-animations`:

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| First tool's leading card | Lead | 0 ms | 180 ms | 8 px rise, opacity .55 to 1 | Static parent |
| Supporting card 1 | Support | 40 ms | 180 ms | 6 px rise, opacity | Overlap |
| Supporting card 2 | Support | 70 ms | 180 ms | 4 px rise, opacity | Overlap; shorter gap |
| Supporting card 3, when present | Support | 100 ms | 180 ms | 4 px rise, opacity | Group finishes at 280 ms |
| Revisited pane | Lead | 0 ms | 160 ms | 4 px rise, opacity | Carries its content; no stagger |
| Segment bubble | State | 0 ms | 260 ms | Transform-only sampled spring | Retargets with current position/velocity |
| Small anchored surface | Lead | 0 ms | 180 ms | .97 scale, 4 px, opacity | Carries rows |
| Dialog | Lead | 0 ms | 250 ms | .97 scale, 4 px, opacity | Content stays together |
| Icon | Feedback | Pointer event | 125 ms | Small rotation/translation | One gesture with control |
| Toast | Feedback | State change | 180 ms enter, 100 ms exit | .97 scale, 6 px, opacity | CSS transitions; no entrance keyframes |
| Reduced-motion group | State | Together, no delays | 125 ms | Opacity only | Collapsed choreography |

Text readings, decorative backgrounds, hardware glyphs and the Controls ring stay still. Repeated filters and keyboard commands do not get a new stagger. Existing charts keep their data behavior; the shipping app still uses server readings. All screenshot data is explicitly synthetic.

Self-review findings and corrections:

| Before | After | Why |
| --- | --- | --- |
| Old hardware/Controls idle loops; decorative effects across workspaces | Removed source loops and replaced production legacy animation policy | Idle surfaces must settle; decorative repetition consumes attention and paint |
| Settings/CS2 thumb animates `left` and `width` | Shared `PrismShell.moveSegment` transform spring | Avoid per-frame layout; preserve reversal continuity |
| Legacy profile picker animates background/border over 560 ms | `homeAnimate` filters frames to transform/opacity and clamps to 260 ms | Avoid animated paint properties during tool use |
| Readouts interpolate text, SVG strokes and glow on every sample | Real values paint once under the production controller | Readable data stays stable; no per-frame text/stroke repaint |
| Hidden wrapper changes did not reach existing dialogs | Wrapper visibility changes queue the contained surface | Update, match, setup and item dialogs share the same entrance policy |
| A removed dialog retained its pending flight | Detached targets cancel in the mutation boundary | Early close and rapid replacement cannot leave effects behind |
| Hidden page could queue one additional frame | Queue rejects hidden/keyboard work; hidden transitions settle | No background scheduler work |
| Native focus scroll cancelled an icon's pending tooltip | Reposition the focused explanation after scrolling; clamp inside viewport | Every focusable icon retains its plain-words glass explanation |
| Busy selector overrode reduced motion | Busy animations exist only in `no-preference`; explicit hidden pause policy | Full reduced-motion and background lifecycle support |
| Old sub-tab springs were absent from the shell's hidden cleanup | Both bubble types cancel on hiding; keyboard input settles the current indicator | No hidden segment flight or keyboard motion tail |
| Centered profile popover inherited a right-hand origin | Origin is top center, verified in dark/day | Match the actual centered trigger |

**Review decision: Approve**, subject to the native performance/feel check below. New movement is transform/opacity only, durations use the existing Prism easing and skill budgets, interruptions cancel or retarget, pointer hover is gated, and keyboard/reduced-motion paths are covered. Reviewed implementation references: `assets/prism/motion.js:19` (visible targets), `:31` (interruption), `:52` (one entrance), `:72` (bounded flush), `:86` (hidden queue), `:116` (cleanup); `assets/prism/motion.css:3` (property policy), `:21` (icons), `:65` (toast transitions); `assets/prism/shell.js:15` (shared spring); `assets/prism/tooltips.js:132` (focus/scroll); `index.html:7960` and `:7975` (existing Launcher motion hooks).

Final validation consists of every prior check plus the new production motion matrix and capture supplement. All API actions use fixtures. The final totals are recorded below and in the JSON manifests; the original assertions are unchanged.

| Check | Passed | Failed |
| --- | ---: | ---: |
| `check_workbench.cjs` | 33 | 0 |
| `check_home_launcher.cjs` | 204 | 0 |
| `check_faceit_dashboard.cjs` | 81 | 0 |
| `check_stats_merge.cjs` | 81 | 0 |
| `check_graphics_workspace.cjs` | 61 | 0 |
| `check_inventory_workspace.cjs` | 11 | 0 |
| `check_keyboard_workspace.cjs` | 2,868 | 0 |
| `check_fixit_toolbox.cjs` | 97 | 0 |
| `check_setup_wizard.cjs` | 209 + boot gate | 0 |
| `check_aimmatch.cjs` | 343 | 0 |
| `check_apps_tiles.cjs` | 108 | 0 |
| `check_config_files.cjs` | 73 | 0 |
| `check_connection_startup.cjs` | 8 | 0 |
| `check_goxlr_sound.cjs` | 105 | 0 |
| `check_server_ping_widget.cjs` | 535 | 0 |
| `check_prism_quicksetup.cjs` | 155 | 0 |
| `check_prism_sounds.cjs` | 222 | 0 |
| `prism_build_capture.cjs` | 88 | 0 |
| `prism_components_capture.cjs` | 319 | 0 |
| `check_prism_motion.cjs` | 190 | 0 |
| `prism_motion_refresh.cjs` | 16 | 0 |
| **21 distinct behavioral harnesses** | **5,807 + boot gate** | **0** |

The new matrix includes first-load/repeat choreography, current-position spring reversal, real hover/press cancellation, keyboard focus/navigation, reduced-motion fades, early modal closure, repeated toasts, hidden-page cleanup, long-list visibility, actual sensor-value updates, bounded profile-picker motion, all ten themes at 760/1100/1440 widths, icon explanations, twelve settled idle traces and six manually paused navigation frames. Every original workspace's 1.2-second trace has **0 Layout / 0 Paint / 0 running animations**. Headless browser exceptions: zero.

The screenshot review also found incomplete historical fixture payloads for Overlay, Config Files, script totals and match halves. The fixture host now supplies the fields the production renderers require. `prism_motion_refresh.cjs` verifies and refreshes those views and adds overlay-detail/item-viewer/profile-popover captures. The 319-check full component matrix was repeated after fixture completion. Motion 190 and shell 88 were rerun without captures after the hidden-segment cleanup; the existing pictures have unchanged settled geometry. These were fixture corrections; no renderer error was hidden or application feature removed.

Additional checks pass: all 39 JavaScript files in the audit and six inline script bodies compile; the review Python script parses; `git diff --check` is clean. The decoded scan of 64 web HTML/JS/CSS/SVG sources finds **zero emoji matches**. All **92 PNGs** fully decode at the required dimensions and were visually reviewed, including the six chronological motion frames. The source hashes and exact file list are in `step5-manifest.json` and `step5-decoded.json`.

Verification tools: `prism_motion_regressions.cjs` runs every prior `check_*.cjs` plus the shell and full-page component harnesses, saving individual logs under `tmp/prism-step5/regressions/`. It restores only tracked PNG/WebM artifacts that were clean at task start. `check_prism_motion.cjs` uses the real production page/handlers with synthetic HTTP replies and CDP gestures. `prism_motion_audit.cjs` compiles sources, scans decoded web text for emoji, hashes shipping files and checks capture dimensions. `prism_motion_review.py` fully decodes captures and creates labeled contact sheets.

Captures are `build/step5-*-{dark,day}.png`, 1440×900 at device scale 2 (2880×1800 PNG). They cover every original workspace, NVIDIA, every gear subsection, Play, Stats, Advanced, gear, dialogs, toasts, tooltip and six paused frames of an actual navigation gesture. Reports: `step5-checks.json`, `step5-regressions.json`, `step5-manifest.json`, `step5-decoded.json`; review sheets: `step5-review-*.png`. The existing local build exclude still applies; Claude must explicitly include desired artifacts in the local commit.

All API writes, launches and setup actions in these checks are local fixtures. No live settings or game launch was used. Chrome runs headless with GPU disabled for deterministic verification; native Windows/WebView GPU frame pacing and perceived motion need the owner's real-device check. This report does not claim a measured native 60 fps. Claude owns the Python suite and local commit. Delivery to the owner's existing Claude session remains local/unacknowledged until that session reads `docs/AGENT_UPDATES.md`.
