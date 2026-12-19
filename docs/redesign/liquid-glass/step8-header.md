# Prism step 8: header

Local, uncommitted on `codex/liquid-glass`, base
`25f57f90a38a488f0559019dc74a0e9c30a6db71`. Step 8 only.
No staging, commit or publication. Claude owns the Python suite and local commit.

The header is one 80px glass bar. Logo and live chips share its left track,
the preset occupies its exact centre, and account, Update centre, Sync and gear
share the right track. Controls are 44px high, centred vertically, with bounded
gaps. Compact layouts keep all four live readings and all controls available.
The account footer separator is removed; Sync is an icon with its existing
live status explanation. Avatar overlays now resolve to their owning icon's
glass tooltip on hover as well as focus. Focus-induced repositioning restores
the native title before resolving its words, preserving the original explanation.

Production files: `cs2cfg/web/index.html`,
`cs2cfg/web/assets/prism/header.css`, `assets/prism/tooltips.js`.
Every original static ID is preserved; the common `.tabs` ancestor still owns
guarded navigation and keyboard activation. Only the connection popup's position
helper changes: viewport coordinates convert to its new header offset parent,
keeping the report inside narrow windows. All other inline handlers, backend
and workbench code remain unchanged. The existing
`cs2cfg.spec` Prism glob packages the stylesheet; no asset folder was added.

## Final validation

| Check | Result |
| --- | --- |
| All 20 earlier `tools/check_*.cjs`, Prism shell and full-page components | 22 harnesses passed, 0 failed; shell 88, components 319 |
| Step-8 production header matrix | 840 checks passed, 0 failed; 23 distinct behavioral harnesses total |
| Extra targeted runs | Four related harnesses passed; header detail supplement 66/66; compact popup probe and clean crop refresh passed |
| Themes / widths | All 10 themes at 760 / 1100 / 1440; breakpoint neighbours and 100%/long readings at five widths |
| Hover / focus / behavior | Every visible header icon explains itself; original tab targets, real clicks, keyboard Enter, panels, Escape, reduced motion and title retention pass |
| Settled Play / Stats / Advanced / gear | Four 1.2s traces: 0 Layout, 0 Paint, 0 running animations |
| Source audit | 69 decoded web sources, 0 emoji matches; 39 JS files + 6 inline bodies compile; original ids and other handlers preserved |
| Packaging / whitespace | Existing Prism datas glob covers the asset; `git diff --check` passes |
| Captures | 54 fully decoded and visually reviewed PNGs, plus 9 review sheets |

An initial segment-retarget timing assertion failed during concurrent browser
work; its unchanged 190-check motion harness passed in isolation. The shell
caught a real focus/scroll title-resolution bug, fixed above; its unchanged
88 checks pass again. Initial failures remain in the regression records.
Test drivers were corrected to use the existing live Sync detail, avoid a
private profile method, and send a complete Enter keystroke with paired keyups.
No existing feature assertions or selectors were removed or relaxed.

No known Step-8 break remains. Claude still runs the Python suite and makes the
local commit; Edy verifies native Windows/WebView/game feel. Delivery to the
existing Claude session is local and unacknowledged until that session reads
`docs/AGENT_UPDATES.md`.

## Artifacts

All files are under `docs/redesign/liquid-glass/build/`:

- `step8-header-before-{dark,day}.png` and `step8-header-after-{dark,day}.png`.
- `step8-{play,stats,advanced,gear}-{dark,day}.png`, plus every other original
  workspace, NVIDIA, account/sync/connection/preset/update panels and Sync tooltip.
- `step8-header-{760,1100}-{dark,day}.png` and eight additional theme crops.
- `step8-checks.json`, `step8-regressions.json`, `step8-position-regressions.json`,
  `step8-manifest.json`, `step8-decoded.json` and `step8-review-*.png`.

There are 38 full-window renders at 1440x900 / 2x (2880x1800 PNGs), plus 16
header crops at 1440x160 / 2x. The narrow viewport crops share that same wide
canvas for comparison. The two final header crops were refreshed with focus
cleared, so the comparison shows the resting bar. No production change followed
the passing matrix; this refresh only changes capture state.

Verification files: `tools/check_prism_header.cjs`, `prism_header_checks.cjs`,
`prism_header_regressions.cjs`, `prism_header_audit.cjs`, `prism_header_review.py`,
and the step-8 dispatch in `prism_components_capture.cjs`.

## Motion review

| Before | After | Why |
| --- | --- | --- |
| Independent fixed/absolute header pieces | One static grid; no animated layout properties | Resizing resolves immediately, without elements travelling through each other |
| Avatar layer intercepts pointer over the Steam icon | Tooltip recognises the owning `.dock-face` | The same short explanation works across the entire icon and on focus |
| Repositioning a focused tooltip can resolve its temporarily removed title as generic text | Restore the native title before resolving words again | Focus/scroll retains the same specific explanation; shell regression assertions stay unchanged |

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Header, logo, readings, groups | Static | — | — | None added | Stable reading/navigation surface |
| Tooltip | Support | Existing 220ms hover delay; immediate on focus | Existing 125ms enter / 100ms exit | Scale .97 + opacity; focus instant, reduced motion opacity | One trigger-owned explanation |
| Button / icon | Feedback | Existing pointer interaction | Existing 160ms press / 100ms release; icon 125ms | Transform / opacity | Reuses Prism controller; no additional entrance |

Gate: frequently used toolbar; geometry remains still. No header stagger, new
idle scheduler, keyframes or persistent layer hints. Existing press, tooltip
and preset motion remains interruptible, with keyboard and reduced-motion paths.
Review decision: **Approve**. Native WebView/GPU feel remains an owner check; headless traces do not prove it.

## Reproduce

```powershell
node tools/prism_header_regressions.cjs
node tools/check_prism_header.cjs
node tools/prism_header_audit.cjs
& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_header_review.py
git diff --check
```

All API replies and writes in these browser tools are synthetic. They do not
launch CS2, apply settings or contact the live backend. `PRISM_NO_CAPTURE=1`
skips PNG output. `PRISM_HEADER_DETAILS=1` runs just the screen/panel supplement.
The baseline crops were captured from the production page before the header edit.
Build artifacts remain locally ignored; explicitly include desired `step8-*`
PNG/JSON files when Claude makes the local commit.
