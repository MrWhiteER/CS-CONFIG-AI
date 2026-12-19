# Prism step 6: Simple game options and original previews

Completed locally on `codex/liquid-glass`, base `a0fcf61` (step 5). No staging,
commits or publication. Step 7 is outside this batch. Python suite and the local
step commit belong to Claude; native WebView/CS2 verification belongs to the owner.

## Behavior and files

`cs2cfg/web/index.html` mounts the Simple Play section and existing-folder
`assets/prism/simple.css` / `simple.js`. Five model options use the existing
`POST /api/cfg/settings/apply` path with the selected account and original
file/line/source/unset metadata:

| Control | Existing convar | On / off |
| --- | --- | --- |
| Player contrast | `r_player_visibility_mode` | 1 / 0; existing High (2) reads as on |
| Follow recoil | `cl_crosshair_recoil` | 1 / 0 |
| Rotate radar | `cl_radar_rotate` | 1 / 0 |
| Wider radar view | `cl_radar_always_centered` | 0 / 1 |
| Background audio | `snd_mute_losefocus` | 0 / 1 |

Reads never write defaults. Missing, custom and read-only options are disclosed.
Pending edits in the same Advanced/common option disable its Simple switch;
unrelated edits survive the save and readback. Saves are single-flight, require
an explicit applied result and matching readback, and expose read/retry on error.
Settings are saved to config; the UI explains using the existing apply key or
next game launch. No claim of immediate live-game application.

The shared loader now rejects stale account/folder/invalidated responses and
rescans a changed folder before reading. Account changes invalidate Simple data.
Auto setup and profile apply wait for an active Simple save; their completion
refreshes Simple values. These hooks use `globalThis`, preserving Node extraction
of the profile code. Existing tabs, features, backend and workbench.js are retained.

`motion.js` and `tooltips.js` exclude scene illustrations from icon hydration.
Actual switch icons remain drawn SVGs with theme-colored strokes and shared
plain-words glass hover/focus explanations. All ten production palettes are used.
No new asset folder: the existing `cs2cfg.spec` prism datas glob packages both files.

## Motion timeline and review

Purpose: occasional, user-requested explanation. Each card uses one synchronized
4,600 ms WAAPI timeline, created only on pointer/focus interest. Keyboard preview
is explicitly required by the owner; it does not delay focus or switch activation.
The UI switch thumb uses the existing 160 ms ease-out token and becomes immediate
for keyboard input and reduced motion.

| Element | Role | Starts / duration | Motion | Relationship |
| --- | --- | --- | --- | --- |
| Before/after captions | Support | 0 / 4,600 ms | Opacity; change at 2,024–2,300 ms | Together with the illustrated comparison |
| Clip progress | Support | 0 / 4,600 ms | Linear scaleX, anchored left | Together with the scene |
| Player contrast | Lead | 2,024 / 276 ms, then hold | Outline opacity | Effect follows baseline |
| Recoil crosshair and shot marks | Lead / support | 0–4,600 ms | Transform / opacity | Fixed aim first, following aim second |
| Radar map and direction marker | Lead / support | 0–4,600 ms | Rotation | Direction turns first; map turns with view second |
| Wider radar map and player marker | Lead / support | 2,024 / 276 ms, then hold | Translation / scale | Together, revealing more map |
| Other-app window and sound marks | Lead / support | 0–4,600 ms | Opacity | Other app appears, muted state changes to audible |

Court geometry, grid, card text, shell and controls remain still while the scene
plays. The fictional training court, target, weapon silhouette, radar plan and
desktop window are original inline SVG geometry. No Valve footage, game textures,
external artwork, downloads or scene audio.

Leave pauses at the current frame. Re-entry resumes; a finished clip replays on
new interest. Continued interest never loops. Only one card runs at once; pointer
interest takes precedence over older focus. Offscreen, navigation, hidden document,
window blur and touch-hover guards suspend playback. Reduced motion cancels all
scene animations and shows a still; no interval or animation rAF runs while idle.

| Before | After | Why |
| --- | --- | --- |
| Completed/paused clips could be restarted by incidental lifecycle work | Completion and new-interest guard in `simple.js` | Finite explanation; no idle loop |
| Previous focus took precedence over the hovered card | Current pointer card takes precedence | The preview follows current interest |
| Retry's hidden attribute lost to button display CSS | Scoped `[hidden]` display guard in `simple.css` | Retry appears only after an error |
| Static wider radar still showed a centered player | Map/player still matches the wider-view explanation | Reduced motion retains the meaning |
| Capture navigation reset the theme or scrolled before its async tab switch | Awaited navigation, palette and card-visibility assertions | Dark/day captures now verify what they show |

Review decision: **Approve** for the scoped motion. No unbounded animation,
animated layout/paint property, inherited-variable animation or permanent
will-change hint was added. Before/after frames and real browser timeline progress
were reviewed. Native GPU frame pacing still needs a Windows/WebView recording;
headless GPU-disabled measurements do not establish native 60 fps.

## Verification and artifacts

Final exact results are recorded in `build/step6-checks.json`,
`build/step6-regressions.json` and `build/step6-manifest.json`.

- All existing `tools/check_*.cjs`, Prism shell and full-page component matrix:
  20 harnesses passed, 0 failed. Source feature assertions were retained.
- Simple matrix: 443 checks passed, 0 failed; 36 captures and no browser errors.
  Together with the 20 regression harnesses: **21 main harnesses passed, 0 failed;
  6,234 checks plus the full-page first-run gate**. The extracted profile harness
  below is an additional passing Node run (22 distinct behavioral harnesses total).
- The profile selection/apply/motion JavaScript extracted by
  `tests/test_profile_rail_web.py` passes directly in Node, without a browser global.
- Source audit: 66 decoded web sources, zero emoji; 39 JS files and six inline
  bodies compile; packaging glob and capture dimensions checked.
- Five settled 1.2 s traces cover Simple options, Play, Stats, Advanced and gear.
  Final result for each: **0 Layout / 0 Paint / 0 running animations**.
  The second run's Stats trace intersected its existing 60 s data refresh; the
  corrected probe completes a data refresh before measuring settled motion.

Reproduction: `node tools/prism_simple_regressions.cjs`,
`node tools/check_prism_simple.cjs`, `node tools/prism_simple_audit.cjs`, then
`& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_simple_review.py`.
The review script only decodes/collates captures; it does not run the Python suite.
HTTP reads/writes use the full production page with synthetic fixtures; no live
game launch or user-setting change was made.

36 PNGs, 1440×900 CSS pixels at deviceScaleFactor 2 (2880×1800 decoded pixels):

- `build/step6-simple-options-{dark,day}.png`
- `build/step6-preview-{contrast,recoil,rotate,radar,audio}-{before,after}-{dark,day}.png`
- `build/step6-simple-{focus-tooltip,save-error,reduced-motion}-{dark,day}.png`
- `build/step6-{play,stats,advanced,gear}-{dark,day}.png`

All 36 are fully decoded; six `step6-review-*.png` sheets support visual review.
The existing local build ignore remains. Claude must explicitly include desired
artifacts when making the owner's local commit. The regression runner restored
only its 30 changed, previously clean tracked PNG/WebM artifacts to task-start
bytes. Existing untracked concept previews are preserved.

No known step-6 feature break remains. Native/live-CS2 verification and Claude's
Python suite/local commit remain outstanding. Existing Claude-session delivery
is local/unacknowledged; its next delivery condition is reading AGENT_UPDATES.md.
