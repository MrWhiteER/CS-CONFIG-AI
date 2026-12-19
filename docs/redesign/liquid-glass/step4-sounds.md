# Prism build step 4: UI sounds

Complete locally, uncommitted on `codex/liquid-glass`, unchanged HEAD `2c83fdf71c3b5b13d108e56b78690c604a3b7370`. No staging, commit or publication. Stop before steps 5–7. Claude owns the Python suite and local commit.

## Changes

- `cs2cfg/web/index.html`: Sounds section in gear; master, typing and launch switches, 0–100 volume, accessible percentage, Preview sounds, save status and retry. Drawn SVGs use the existing themed hover/focus explanations. Preferences hydrate through `applyPrefs`; Play arms a cue and completes it once its existing request is accepted. Rejected requests cancel it; polling never plays it.
- `assets/prism/sounds.js`: live Web Audio synthesis using the overlay's oscillator/filter/envelope approach. Two-tone electric click (35/65 ms), a small typing tick (19 ms), and a six-voice rising launch chord (under 0.9 s). Default volume 40; master/typing/launch default on. Volume uses a quiet perceptual curve. Preview schedules only the enabled sounds, and another preview replaces its old tail.
- AudioContext creation/resume requires a trusted user gesture. Events do not await audio. Clicks throttle at 45 ms, typing at 55 ms. Password, paste/autofill, composition and synthetic input stay silent. Master off/zero volume cancels playing and scheduled voices. Nodes disconnect on completion; hidden pages stop audio and pending launch cues. Failed/slow resumes and unavailable devices stay harmless; stale feedback is discarded. No audio files, idle loops, audio worklets or added dependency.
- All four sound preferences save through the existing `/api/prefs`. Immediate local feedback; serialized writes coalesce to the newest choices. Failures show a plain message and retry; reloading restores the server's choices. Other preferences/features/backend are preserved.
- `assets/prism/sounds.css`: layout and keyboard treatment using the existing ten-theme material, switches, slider and tooltip tokens. NVIDIA's Advanced route hides the gear-only section. The existing `cs2cfg.spec` `assets/prism/*` datas entry packages both files; no asset folder added.
- `tools/check_prism_sounds.cjs`, `prism_sounds_checks.cjs`, `prism_sounds_unit.cjs`, `prism_sounds_audit.cjs`: real production page, native Chrome Web Audio observation, trusted CDP gestures, controlled engine failure cases, source/screenshot audit. The shared `prism_components_capture.cjs` host adds a step-4 fixture branch. All HTTP writes are synthetic; no game launch, live quicksetup or user settings were touched.
- `tools/check_aimmatch.cjs`: scroll Mouse's card into view before checking its existing visibility-gated entrance. The new top-level gear card moved it below the initial viewport. All feature/motion assertions remain intact.

## Validation

Final results: **19 behavioral Node commands passed / 0 failed; 5,601 checks**, plus the full-page first-run gate. The new sound harness includes 25 isolated engine failure/interruption checks. FACEIT is the existing Stats alias; both requested commands were run.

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
| check_prism_quicksetup.cjs | 155 | 0 |
| prism_build_capture.cjs (`PRISM_NO_CAPTURE=1`) | 88 | 0 |
| prism_components_capture.cjs (`PRISM_NO_CAPTURE=1`) | 319 | 0 |
| check_prism_sounds.cjs | 222 | 0 |

The initial Aim Match run failed its offscreen entrance assumption; the corrected fixture rerun passed 343, including its recorded motion. Final counts use that rerun. No assertion was removed or weakened. Native Web Audio is observed rather than replaced in browser tests. Separate engine cases force missing audio, device exceptions, rejected/slow resumes, stale callbacks, off/on interruption, superseded launch tokens and backgrounding.

Additional audit: **7 JS files and 6 inline script bodies compile; 62 decoded web HTML/JS/CSS/SVG files scanned, 0 emoji matches; `git diff --check` passes.** `node tools/prism_sounds_audit.cjs` reproduces syntax/emoji/dimension/source-hash checks. `build/step4-manifest.json` records hashes and all screenshot names; `step4-checks.json` records every sound assertion, native audio observations and traces. `step4-decoded.json` records full Pillow decoding.

All ten real themes and 760/1100/1440 widths pass the sound/material/tooltip matrix. Actual pointer hover waits briefly; keyboard focus immediately gives the same plain-words glass explanation. Native keyboard checkbox/slider behavior, silent passwords, typing throttling, zero level, independent preferences, preview cancellation, save failures/retries/coalescing, reload, accepted/refused/disconnected Play and cancellation during an in-flight launch pass. No browser exceptions.

Settled gear, Play, Advanced and Stats each recorded **0 Layout / 0 Paint / 0 running animations over 1.2 s**, including unchanged live/sync reads. Headless traces do not establish native WebView/GPU performance or hardware listening quality.

## Screenshots

**66 fully decoded and visually reviewed PNGs**, 1440×900 CSS pixels at deviceScaleFactor 2 (2880×1800 files), in `docs/redesign/liquid-glass/build/`. Eight `step4-review-*.jpg` contact sheets were also inspected; the new Sounds controls and save-error state received full-size review.

Every name below has both `-dark.png` and `-day.png`:

- `step4-sounds`, `step4-sounds-focus`, `step4-sounds-tooltip`, `step4-sounds-off`, `step4-sounds-muted`, `step4-sounds-save-error`.
- `step4-play`, `step4-stats`, `step4-advanced`, `step4-gear`.
- `step4-inventory`, `step4-skins`, `step4-graphics`, `step4-nvidia`, `step4-controls`, `step4-scripts`, `step4-builder`, `step4-files`, `step4-fixit`.
- `step4-gear-{nvidia,this-pc,lighting,mouse,steam,apps,look,sound,overlay,config,maps,editing,logs,tools}`.

Primary new section: [dark](build/step4-sounds-dark.png), [day](build/step4-sounds-day.png). Captures use the full production page and original renderers with synthetic HTTP replies. Earlier captures and concept previews are preserved. Build artifacts remain covered by the existing local git exclude; Claude must explicitly include desired PNG/JSON artifacts if they belong in the local commit.

## Motion review

Purpose: action feedback. The new panel stays still; the existing component motion supplies pointer feedback and explanations. No additional entrance, stagger, visualizer or typing animation was added.

| Element | Starts | Duration | Properties / relationship |
| --- | --- | --- | --- |
| Pointer switch | On change | Existing 160 ms ease-out | Thumb transform; one component |
| Keyboard switch | On change | Immediate | No visual travel |
| Preview button | On press/release | Existing 100/160 ms | Transform; audio never blocks the action |
| Icon tooltip | After 220 ms hover; focus immediate | Existing 125/100 ms | Transform/opacity from trigger; no keyboard movement |
| Panel, descriptions, percentages | On state change | Immediate | Static readable layout |

| Before | After | Why |
| --- | --- | --- |
| Shared button display overrode native `hidden` on Retry | Explicit hidden rule in `sounds.css` | Avoid an inactive retry control |
| New switches inherited animated keyboard thumb movement | Keyboard changes are immediate in `sounds.css` | High-frequency keyboard feedback stays direct |

Verdict: **Approve** for step 4. Shared reduced-motion/hover rules remain in force. Native Windows/WebView listening and real-CS2 feel remain owner verification; Python suite and local commit remain Claude's work. No known step-4 break. Existing Claude-session delivery remains local/unacknowledged; no background monitor or publication is running.
