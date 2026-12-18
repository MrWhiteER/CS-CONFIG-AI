# Liquid glass build: Prism (Codex, 2026-12-12)

| Task | State | Next step |
| --- | --- | --- |
| Liquid glass build: Prism - step 1 shell | Complete and committed locally by Claude at `dccb94f` on `codex/liquid-glass`. | No publication. Native/live-game verification remains. |
| Liquid glass build: Prism - step 2 components | Complete and committed locally by Claude at `2f1c8f9` on `codex/liquid-glass`. See `step2-components.md` for checks/captures. | No publication. Owner visual/native Windows check remains. |
| Liquid glass build: Prism - step 3 Auto setup | Complete and committed locally by Claude at `2c83fdf` on `codex/liquid-glass`. See `step3-quicksetup.md`. | No publication. Native owner verification remains. |
| Liquid glass build: Prism - step 4 UI sounds | Complete and committed locally by Claude at `6591b7a` on `codex/liquid-glass`. See `step4-sounds.md`. | No publication. Native WebView listening/real-game feel remains owner verification. |
| Liquid glass build: Prism - step 5 animation | Complete and committed locally by Claude at `a0fcf61` on `codex/liquid-glass`. Prior 21 Node harnesses pass / 0 fail (5,807 checks + boot gate); see `step5-motion.md`. | No publication. Owner native Windows/GPU/live-game feel check remains. |
| Liquid glass build: Prism - step 6 Simple toggles and previews | Complete and committed locally by Claude at `1d78d74` on `codex/liquid-glass`. Five real options and original 4.6 s previews; see `step6-simple.md`. | No publication. Owner native WebView/CS2 verification remains. |
| Liquid glass build: Prism - step 7 Script Builder character | Complete and committed locally by Claude at `8ae8afb`; wrap-up `25f57f9` on `codex/liquid-glass`. Original 15-bone SVG courier; prior 22 Node harnesses / 6,496 checks passed, 0 failed; 56 reviewed dark/day captures. | Edy: native WebView/CS2 acceptance. No publication. |
| Liquid glass build: Prism - step 8 header fix | Complete and committed locally by Claude at `a181d5f` on `codex/liquid-glass`. See `step8-header.md`. | Edy: native Windows/WebView/CS2 acceptance. No publication. |
| Liquid glass build: Prism - step 9 gap fix | Complete and committed locally by Claude at `617d110` on `codex/liquid-glass`. See `step9-gap.md`. | Owner native Windows/WebView/CS2 acceptance. No publication. |
| Liquid glass build: Prism - step 10 segment spacing | Complete and committed locally by Claude at `74b22a2` on `codex/liquid-glass`. See `step10-segments.md`. | Owner native Windows/WebView acceptance. No publication. |
| Liquid glass build: Prism - step 11 collapsed preset picker | Complete locally, UNCOMMITTED on `codex/liquid-glass`, unchanged HEAD `74b22a2`. Selected pill, explicit expansion and accessible dismissal; 26 behavioral Node harnesses pass / 0 remaining failures, picker 2178 unique passes, ten themes/nine widths, 74 reviewed dark/day 2x captures. See `step11-picker.md`. | Claude: Python suite/review/local commit; explicitly include desired ignored step11 build artifacts. Edy: native WebView/CS2 acceptance. No known implementation break; stopped after step 11. No publication; existing-session delivery local/unacknowledged until it reads the log. |

# Liquid glass concepts (Codex, 2026-12-12)

| Task | State | Next step |
| --- | --- | --- |
| Liquid glass concepts - Process step 1 | Concept source committed locally at `4607457`; earlier 21 real-browser PNGs preserved locally. Owner selected Prism. Concept stage is complete. | Step-1 production shell is complete above. No publication; other PC/session sync is unverified. |

# New PC and its screens (Claude, 2026-12-11)

| Task | State | Next step |
| --- | --- | --- |
| Detect new PC and its monitors on first launch | New `cs2cfg/thispc.py`: PC id + each screen's max Hz/size/main. On another PC the home PC's saved Windows changes (refresh, desktop size, window, NVIDIA manual, Crosshair X screen) are set aside, never applied there; one plain notice. Sync no longer moves the hardware-made performance file or frame target either way; compare window shows both PC names, plain labels, no confirm box. Screen picker under Play (shown with 2+ screens, kept per PC, never synced): CS2 opens on the picked screen, uses its refresh, stretch/custom size/scaling on that screen; unplugged pick falls back to main. Launch size capped to the game screen. Local commits on `claude/project-thread-fsif9y` (base a570cd6, v1.27.10); patch in project files `new-pc/`. test_thispc + test_autosync pass; related modules no new failures (WinDLL shim). | Owner GUPDATE; owner check on work PC |

# FACEIT match list via official key (Claude, 2026-12-11)

| Task | State | Next step |
| --- | --- | --- |
| FACEIT match list still 403 on 1.27.10 | Owner chose FACEIT's official Data API. App now reads the match list from open.faceit.com when a FACEIT key is saved (Stats shows a key box when the list fails; key kept on this PC only, not synced). Old site address stays as fallback without a key. Local commit on `claude/project-thread-w8ecc1` (base a570cd6). test_demos, test_stats_web, stats browser check pass. Not tried with a real key. | Owner GUPDATE; owner makes a key and tests |

# Stats page empty + FACEIT 403 (Claude, 2026-12-11)

| Task | State | Next step |
| --- | --- | --- |
| Fix empty Stats page and FACEIT 403 | FACEIT match list 403: now sends FACEIT's own site headers and retries on api.faceit.com; plain message if still refused. Profile name/ELO now kept when only the match list fails (was blank "FACEIT player"). "Restart CS2" hint now only shows until CS2 has actually sent the feed. Local commit on `claude/project-thread-w8ecc1` (base fafe58d, v1.27.9); patch in project files `stats-403/`. test_demos (1 old DNS-only failure) + test_stats_web (WinDLL shim) pass. FACEIT not reachable from cloud, so the 403 fix is unverified live. | Owner GUPDATE; owner check on home PC |

# Overlay liquid glass + neon (Codex, 2026-12-09)

| Task | State | Next step |
| --- | --- | --- |
| Liquid glass + TRON overlay animation | Complete locally in `cs2-overlay-glass`, `claude/project-thread-9832wb` at unchanged `070529a` plus uncommitted edits. Required 54 Python tests, six Node scenarios, 7-renderer/10-theme smoke, standard/reduced-motion review pass. Idle trace: zero layout/paint. Report: `docs/overlay/GLASS_NEON_REVIEW.md`. | Owner live-CS2 brightness/acrylic/GPU feel check; existing Claude acknowledgement pending. No commits, pushes, PRs or merges performed or requested. |

# Overlay see-through glass (Claude, 2026-12-09)

| Task | State | Next step |
| --- | --- | --- |
| Make in-game overlay see-through like Steam | Panel window now really see-through (Windows glass: game blurred and dimmed behind, Win11 acrylic / Win10 blur), placed in pixels on the game's screen (fixes stretched blurry text), no blurred text shadows. Game sound kept on (`snd_mute_losefocus 0` in saved convars while CS2 is closed). No Save buttons in the overlay: settings save on change, layouts/setups apply on pick, lineup editor saves on leaving. Local commit on `claude/project-thread-9832wb` (base 5081b34, v1.27.8), patch in project files `overlay-glass/`. Overlay module tests pass (Linux WinDLL shim) | Real Windows check of the glass; Codex neon/TRON pass complete locally above; publication remains on hold |

# Lineup stand and aim pictures (Claude, 2026-12-03)

| Task | State | Next step |
| --- | --- | --- |
| Lineups round card and picture marks | Round card: on/off, place (6 spots), size (3) in the Lineups window; shows only at round buy time, not all warmup. Pictures keep their shape on resize; stand/aim marks resizable with icon choice; close-up beside each picture. Local on `claude/project-thread-hi31or` (base 91a11d4). | Owner GUPDATE; in-game check |
| Fix lineup stand and aim pictures | Save lineup could not be clicked: the panel's click-through bottom bar style also hit the editor's footer; fixed. Both pictures were the same: the game's own window surface returns a stale frame. Now copies the screen over the game area; same picture twice is refused. Review buttons froze because every 1 s refresh sent both full pictures; now sent once. Local commit on `claude/project-thread-hi31or` (base e46ebd6, v1.27.6), patch in project files `lineup-pictures/`. | Released in v1.27.7 (91a11d4); owner in-game check |

# Close launched apps on quit (Claude, 2026-12-03)

| Task | State | Next step |
| --- | --- | --- |
| Close launched apps when app closes | Quitting the app (tray Quit, crash or kill) closes the programs it started this run: Crosshair X, FACEIT, FACEIT Anti-Cheat, companions. FACEIT waits until CS2 is closed. Local commit on `claude/project-thread-baakja` (base 2e7ddcf, v1.27.5). 7 new tests pass; related modules no new failures | Owner GUPDATE to push and open the PR; owner check on the home PC |

# Unknown command !5v5 / !warmup (Claude, 2026-12-03)

| Task | State | Next step |
| --- | --- | --- |
| Fix unknown command 5v5 in CS2 | App now turns a deleted profile's switch alias back on when the file is back (scan, backed up). Local commit on `claude/project-thread-f3n7fz` (base 2e7ddcf, v1.27.5). test_cfg + test_mapconfig 157 passed | Owner GUPDATE to push and open the PR; owner OK to fix alias.vcfg now by hand |

# Crosshair X display mode (Claude, 2026-12-03)

| Task | State | Next step |
| --- | --- | --- |
| Add crosshair display mode setting | Apps > Crosshair X card picks Simple overlay or Game Bar widget, and the screen for Simple overlay; written to Crosshair X's own settings file (restarts it if running). Local commit on `claude/project-thread-a27apf` (base 0218bea, v1.27.4). 7 new tests pass; Apps browser check 108 passed | Owner GUPDATE to push and open the PR; owner check on the home PC |

# Bug sweep (Claude, 2026-12-03)

| Task | State | Next step |
| --- | --- | --- |
| Find and fix bugs across all tools | 17 fixes plus 15 regression tests, local commit on `claude/project-thread-rk14sh` (base 2e4bed4, v1.27.2). Module tests show no new failures; Linux-only failures unchanged | Owner GUPDATE to push and open the PR; in-game checks on the home PC |

Not fixed, reported for follow-up: launcher stretch restore on failed or `--no-wait` launch (left for the Steam launch thread), lineup picture key kept bound after an aborted session, RGB sync double thread on slow providers, NVIDIA preset compare, private inventory retry timing, map put-back for keys with no known normal bind.

# Current batch

| Task | State | Next step |
| --- | --- | --- |
| Create original CT and T Launcher scenes | Dark workshop scenes with fitted balaclavas, fuller pointed hoods and smoked goggles; both previewed in the Launcher | Owner visual review |
| Remove keyboard and handheld RGB from the Launcher | Removed the visual overlays and Launcher palette request; physical-device RGB tested | Included in the approved v1.27.2 batch |
| Show the CS2 loading banner on the monitor | Bundled the exact static image from the linked Steam post and checked both screen fits | Included in the approved v1.27.2 batch |
| Stop Launcher scene animation during CS2 | Verified launch, running-process and reduced-motion behavior | Included in the approved v1.27.2 batch |
| Launcher profile card labels | Removed the three numbered labels and verified the cards in Chrome | Included in the approved v1.27.2 batch |
| Desk mixer lights | Removed the yellow light overlay and verified the preview in Chrome | Included in the approved v1.27.2 batch |
| Controls tab name | Renamed the keyboard and mouse workspace and its shortcuts | Included in the approved v1.27.2 batch |
| End triggering the microphone script | Saved binds and offline alias flow checked; current game bind unverified | Check the game console while reproduced |
| Steam and Accounts settings | Merged the login, account options and Steam client settings in the Steam tab | Included in the approved v1.27.2 batch |
| CS2 Settings Recommended tab | Removed the pane; retained the game categories and apply-key control | Included in the approved v1.27.2 batch |
| Connection speed checks | Startup download test removed; the test runs from the Connection card | Included in the approved v1.27.2 batch |
| Sidebar Rescan and version row | Removed the row; hardware rescan is under This PC | Included in the approved v1.27.2 batch |
| FACEIT flash and utility stats | Added both scoreboard fields from FACEIT match totals | Included in the approved v1.27.2 batch |
| Premier flash and utility stats | Added replay-backed totals and verified the reader with a real Mirage demo | Included in the approved v1.27.2 batch |
| Windows title bar | Verified icon-only dark caption with native controls on Windows 11 | Included in the approved v1.27.2 batch |
| Script Builder File view | Added exact generated block preview and validated command editing | Included in the approved v1.27.2 batch |
| Claude Launcher handoff | Queued locally | Retry after reported reset at 22:00 Asia/Dubai |

Work is local on `codex/launcher-static-ace-scene`.

## Prior Inventory batch

| Task | State | Next step |
| --- | --- | --- |
| Refresh and filter owned Steam Inventory | Implemented and checked with a live Steam read | Included in the approved v1.27.2 batch |
| Inspect items and listen to owned music kits | Shared previews implemented and browser checked | Included in the approved v1.27.2 batch |
| Interactive sticker showcase | Implemented with map-inspired lighting presets | Included in the approved v1.27.2 batch |
| Sell multiple Steam items | Local multi-item selection and per-item Steam handoff implemented | Direct bulk submission needs a Valve-supported listing integration |

Inventory work is on `codex/inventory-workspace`, based on local `8171136`.

## Prior Stats and Launcher batch

| Task | State | Next step |
| --- | --- | --- |
| Bundle offline Stats map pictures | Implemented and verified locally | Included in the approved v1.27.2 batch |
| Animate profile changes inside Launcher cards | Implemented with a transparent background and verified locally | Included in the approved v1.27.2 batch |
| Remove the Launcher Review settings banner | Removed locally | Included in the approved v1.27.2 batch |
| Claude handoff for Stats and Launcher changes | Queued in the agent log | Check the existing session after its reported reset |

The local branch is `codex/offline-map-art-inline-profile`, based on
`de0bdb0`. Included in the v1.27.2 release batch.

## Previous audit batch

Owner authorized fixing the audit findings and building the proposed tools,
then explicitly authorized GUPDATE after completion and verification.
The audit batch shipped in 1.27.1. The table below records its prior local
handoff before publication.

| Task | State | Next step |
| --- | --- | --- |
| Atomic config saving and editor conflicts | Implemented locally | Final regression/release gate |
| Failed cloud pull accounting | Implemented locally | Final regression/release gate |
| Script release, recursion and input validation | Implemented locally | Final review and simulation coverage |
| Map baseline restoration and concurrent state | Implemented locally | Final regression/release gate; live-game follow-up |
| Updater path quoting | Implemented locally | Generated PowerShell parse check |
| Settings overflow and honest status | Implemented locally | UI verification |
| Four broken browser harnesses | All four pass locally | Run consolidated verification |
| Interactive script debugger | Backend and UI implemented | Workflow verification |
| Home / Work sync comparison | Backend and UI implemented | Workflow verification; real cloud follow-up |
| Preset A/B benchmark | Backend and UI implemented | Recorded-data verification; live capture follow-up |
| Winning-config trace and undo | Backend and UI implemented | Workflow verification |
| Diagnostic preview and ZIP export | Backend and UI implemented | Workflow verification |
| Guided practice and saved-value verification | Backend and UI implemented | Workflow verification; live-game follow-up |
| Consolidated verification / CI | Implemented locally | Full run and release integration |
| Approved publication | Release candidate built, version 1.27.0 | Publish after final checks |
| Claude handoff | Queued; acknowledgement pending | Delivery after reset/resumption; shared notes travel with approved publication |

Other existing worktrees are preserved. This file tracks this batch; older
Claude tasks retain their existing ownership. Do not infer live-game success
from synthetic tests or mark publication complete before it actually occurs.

# Aim match GUI (Codex, 2026-12-08)

| Task | State | Next step |
| --- | --- | --- |
| Aim match GUI | Round 1 committed locally at `a1e2fd1` on `codex/aim-match-gui` (verified Dec 9); earlier browser run 135 passed. Owner requested Round 2 below after screenshot review. | Continue with the Round 2 handoff below; Python verification remains for Claude. |

## Aim match GUI round 2 (Codex, 2026-12-09)

| Task | State | Next step |
| --- | --- | --- |
| Aim match GUI round 2: dynamic pictures and explanations | Part A committed locally at `e316ea6` on `codex/aim-match-gui` (verified Dec 9). Previous run: 300 browser checks; backend/API unchanged. | Part B below extends the same UI. Python verification and owner visual review still outstanding; publication/Claude delivery not verified here. |

## Aim match GUI round 2 part B (Codex, 2026-12-09)

| Task | State | Next step |
| --- | --- | --- |
| Aim match GUI round 2 part B: PNG explanations and more motion | Published on GUPDATE (Dec 9): branch rebased on main 5081b34, pushed, PR #78 open. test_aimmatch 7/7, full suite OK (1 skip), 343 browser checks. Owner approved the screenshots. | Owner review/merge of PR #78; release only with explicit release approval; live in-game check. |

# Liquid glass build: Prism step 2 (Codex, 2026-12-14)

| Task | State | Next step |
| --- | --- | --- |
| Liquid glass build: Prism - step 2 components | In progress locally on `codex/liquid-glass`, HEAD `dccb94f`. Step 1 is committed; prior status above predates that commit. Shared glass components, pointer light, icon tooltips and ten-theme coverage. | Codex: implementation, all relevant Node checks, shell/component harnesses and dark/day captures. Claude: Python suite and local commit after handoff. No publication authorized; existing Claude session delivery remains local/pending. |
