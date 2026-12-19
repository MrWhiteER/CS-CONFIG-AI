# Prism build step 3: Simple Auto setup

Complete locally on `codex/liquid-glass`, based on unchanged HEAD `2f1c8f92a19d29966dce6e89419f2d1bc414b460`. Uncommitted for Claude's review, Python suite and local commit. No staging, publication or real settings application. Steps 4–7 are untouched.

## Changes

- `cs2cfg/web/index.html`: Simple Play setup panel, Competitive/Balanced/Quality glass segments, large Auto setup action, three original SVG result icons and focus/hover explanations. Simple desktop hero is shorter to expose setup; narrow layouts retain their existing hero. Old picture cards remain available in Advanced. The optional `paintIntent` hook keeps the choices aligned with existing preferences and the profile rail.
- `cs2cfg/web/assets/prism/quicksetup.{css,js}`: shared shell bubble and theme/material tokens, keyboard selection, quiet preset selection, single-flight `POST /api/quicksetup {intent}`, short ordered result fills, distinct Set/Skipped/Failed/Unconfirmed states, exact server result text, and retry after request/refusal/invalid-response errors. Partial responses carried by `api()` exceptions retain all returned parts. `running:true` asks the user to close CS2 and run setup again. Selecting another preset clears old results without applying anything. Loading/reveal motion stops offscreen, on navigation, hidden document, keyboard use and reduced motion; the request itself continues once.
- Existing `assets/prism/*` PyInstaller datas already includes both new files. No asset folder, backend, Python test, `workbench.js` or API-contract change.
- `tools/check_prism_quicksetup.cjs` and `prism_quicksetup_checks.cjs`: full production page/handlers with a local synthetic HTTP API, including all failure modes and captures. `prism_components_capture.cjs` supplies the shared fixture host and never proxies to a live service. `prism_quicksetup_audit.cjs` reproduces the emoji/syntax/source-manifest scan. `prism_build_capture.cjs` now supports validation without replacing older shell screenshots.
- Legitimate regression-fixture adjustments: Fix It counts only its own idle tiles; the old launcher-card check explicitly uses Advanced; server-region geometry keeps the exact nine-pixel drop-up gap when space permits and verifies the existing top-bar clamp with the compact Simple hero otherwise. No feature assertions removed.

## Validation

Final results: **18 Node commands passed, 0 failed; 5,379 checks**, plus the full-page first-run gate. FACEIT dashboard is the existing alias of the Stats check and is counted because both requested commands were run.

| Command (`node tools/…`) | Passed | Failed |
| --- | ---: | ---: |
| check_workbench.cjs | 33 | 0 |
| check_home_launcher.cjs | 204 | 0 |
| check_faceit_dashboard.cjs | 81 | 0 |
| check_stats_merge.cjs | 81 | 0 |
| check_graphics_workspace.cjs | 61 | 0 |
| check_inventory_workspace.cjs | 11 | 0 |
| check_keyboard_workspace.cjs | 2,868 | 0 |
| check_fixit_toolbox.cjs | 97 | 0 |
| check_setup_wizard.cjs | 209 + boot gate | 0 |
| check_aimmatch.cjs | 343 | 0 |
| check_apps_tiles.cjs | 108 | 0 |
| check_config_files.cjs | 73 | 0 |
| check_connection_startup.cjs | 8 | 0 |
| check_goxlr_sound.cjs | 105 | 0 |
| check_server_ping_widget.cjs | 535 | 0 |
| prism_build_capture.cjs (`PRISM_NO_CAPTURE=1`) | 88 | 0 |
| prism_components_capture.cjs (`PRISM_NO_CAPTURE=1`) | 319 | 0 |
| check_prism_quicksetup.cjs | 155 | 0 |

Nine changed/new JS files and six inline script bodies compile. Recursive grep of all **60** web HTML/JS/CSS/SVG files, including decoded JS Unicode escapes and numeric HTML entities, finds **0 emoji matches** (Emoji_Presentation, emoji selectors, keycaps and joiners). `git diff --check` passes.

The new matrix covers all ten real themes at 760/1100/1440 widths, glass materials and icon explanations, all three request intents, no apply on selection, double-fire protection, ordered/reordered/missing parts, skipped and failed parts, HTTP errors carrying partial results, refusals, disconnects, invalid JSON, escaped server text, retry, running CS2, navigation during a request/reveal, scrolling offscreen, keyboard and reduced motion. No browser exceptions in the final run. The shared component matrix also verifies the existing app-wide icon explanations.

Settled Setup, Advanced and Stats traces each record **0 Layout / 0 Paint / 0 running animations** over 1.2 seconds, including unchanged live/sync reads. Stats measurement waits for its existing finite chart entrance. These are fixture/headless results, not a native WebView/GPU/60 fps claim.

Reproduce capture with `node tools/check_prism_quicksetup.cjs`; use `PRISM_NO_CAPTURE=1` for validation only. Run `node tools/prism_quicksetup_audit.cjs` for the source audit/manifest. No npm packages or Python browser dependency required. The Odoo Python executable was used only to decode PNGs and make review contact sheets; the app/Python suite was left to Claude as instructed.

## Screenshots

**26 PNGs**, decoded and visually inspected, at 1440×900 CSS pixels and deviceScaleFactor 2 (2880×1800 files), under `docs/redesign/liquid-glass/build/`:

- `step3-{play-ready,play,stats,advanced,gear}-{dark,day}.png`
- `step3-setup-{ready,busy,success,skipped,failed,running,error,tooltip}-{dark,day}.png`

Evidence: `step3-checks.json`, `step3-manifest.json`, `step3-image-review.json`, `step3-regressions.json` and six `step3-review-*.jpg` contact sheets beside the PNGs. The manifest records exact production-source hashes. Build artifacts remain locally ignored as before; explicitly include desired PNG/JSON files in Claude's local commit. Thirty unrelated tracked regression images/videos regenerated by checks were restored to their verified task-start HEAD bytes. Earlier untracked concept previews are preserved.

## Motion timeline and review

Purpose: occasional setup feedback and explanation of the returned work. The result wave presents completed server work; it does not pretend to stream backend progress. Existing Prism press/tooltip/bubble tokens are reused.

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Intent bubble | Lead: selection | Pointer choice | Existing 260 ms spring | Transform | Interrupts and retargets; keyboard is instant |
| Button press/release | Feedback | Real press/release | Existing 100/160 ms | Scale | One material surface |
| Busy glyph | State indication | Request starts | 900 ms linear cycle while waiting | Rotation | Stops with request/reveal; no offscreen/keyboard/reduced-motion loop |
| Picture fill | Lead: first outcome | Reply + 0 ms | 180 ms | ScaleY .14→1 + opacity, existing ease-out | Begins the ordered wave |
| NVIDIA fill | Support | Reply + 70 ms | 180 ms | Same | Overlaps picture |
| Aim fill | Support | Reply + 120 ms | 180 ms | Same | Overlaps NVIDIA; group settles by 300 ms |
| Icon explanation | Explanation | Existing 220 ms hover delay; focus immediate | Existing 125/100 ms | Opacity + trigger-origin scale | Shared glass tooltip |

Still elements: result text stays fixed for reading; panel stays fixed while results fill; choices do not get a second entrance; surrounding Play content does not move in response to a result. Reduced motion/keyboard collapses the wave to readable final results. Leaving the view cancels pending reveal timers and completes results without replay on return. Actual mutation times and fill keyframes are recorded in `step3-checks.json`; tests verify the non-uniform picture/NVIDIA/aim order even if the server array is reordered.

| Before | After | Why |
| --- | --- | --- |
| A loading glyph could continue below the scroll viewport | Intersection/visibility observers stop it; hidden reveal finishes immediately (`quicksetup.js:134`) | Avoid work outside the view and deferred animation on return |
| A long uniform result queue | Overlapping 0/70/120 ms starts; 180 ms fills (`quicksetup.js:63`) | Explain order within 300 ms |
| Raw network/JSON/HTTP wording | Short plain-words recovery guidance (`quicksetup.js:119`) | Keep implementation details out of the product flow |

Verdict: **Approve** for Step 3. No unresolved motion or feature failure found. Remaining feel check is the owner's native Windows/WebView review, especially the intent-bubble reversal and busy-to-result handoff. Claude next: review, run the Python suite and make the local step-3 commit. Existing Claude-session acknowledgement remains pending/local; there is no background monitor or publication.
