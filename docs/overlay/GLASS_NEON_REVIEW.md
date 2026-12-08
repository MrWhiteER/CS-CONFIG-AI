# Liquid glass + neon animation review

2026-12-09 · Codex · `claude/project-thread-9832wb` at `070529a` plus local edits.
Reviewed using the owner's `animate`, `choreograph`, `animation-performance`,
and `review-animations` skills, including their recipes and standards.

## Gate and ingredients

Purpose: spatial consistency when opening/closing; feedback on press and focus;
state indication on open dock tools. Hover feedback is brief and subtle. The
owner's explicit brief takes precedence over the skills' default prohibition
on keyboard-triggered entrances and decorative idle motion. There is no delay
in enabling controls; text, menu rows, charts and settings do not animate
independently. Reduced motion disables movement, delays and loops completely,
as explicitly requested by the brief.

CSS transitions retarget on interruption. CSS keyframes are confined to the
two tiny decorative dock-border strips. No library, animation timer, animated
shadow, animated blur, inherited per-frame variable or blanket `will-change`.
`display` is a discrete visibility handoff for individual window exits; the
interpolated properties are exclusively `transform` and `opacity`.

## Timeline

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Dock (`panel.css:63`) | Lead | 0 ms | 220 ms | 18 px rise + fade | Leads the workspace |
| Backdrop/header/shortcut (`panel.css:25`, `panel.css:74`) | Decoration | 0 ms | 220 ms | Opacity only | Together with dock |
| First open window (`panel.js:133`) | Support | 30 ms | 220 ms | 8 px rise, .96 → 1 + fade | Overlaps dock |
| Second open window | Support | 60 ms | 220 ms | Same whole-window motion | Overlaps first |
| Remaining open windows | Support | 80 ms maximum | 220 ms | Same whole-window motion | Compressed final beat; total ≤300 ms |
| Window top edge (`panel.css:105`) | Decoration | With its window | 220 ms | Thin gradient expands + fades | Lands with window; explicitly requested edge sweep |
| All exits | Support | 0 ms, no stagger | 120 ms | Reverse travel + fade | Together; matches existing native hide delay |
| Dock press (`panel.css:72`) | Feedback | Press | 100 ms press / 160 ms release | .97 scale; glow opacity | Glow lands with press, no queued pulse |
| Hover/focus edges (`panel.css:102`) | Feedback | Pointer/focus | 160 ms | Prepainted glow opacity | Fine-pointer hover gated; keyboard focus visible |
| Dock border strips (`panel.css:108`) | Decoration | Idle | 12 s loop | Translate + fade; 2 px high | Two strips only; pauses on interaction/hidden, absent in Pro |

Contents stay still because the window carries them. Graphs and telemetry update
without style motion so data remains readable. Dock icons do not bounce on hover.
The game itself receives only the existing native glass and a static page dim.

## Findings and fixes

| Before | After | Why |
| --- | --- | --- |
| Restarting `appear` keyframe and body fade layered with window motion | Interruptible whole-window transitions; no animated body wrapper (`panel.css:41`) | Repeated toggles retarget; one entrance per container |
| Competing late glass rules, blurred text shadows and SVG filters | One glass surface system; native text, no content filters (`panel.css:93`) | Crisp settled glyphs; no extra web blur pass |
| Dock rebuilt every toggle | Reuse buttons; replace only when order/enabled set changes (`panel.js:67`) | Keeps keyboard focus and press/hover feedback intact |
| Glass fill/decorations still visible at 0% | Explicit transparent surface and suppressed decorative pseudo-elements (`panel.css:81`) | Preserves clear-widget meaning in every theme |
| Invisible dock loops in Pro (`--glow:0`) | Remove those animations (`panel.css:112`) | No compositor work for invisible decoration |
| Hidden-document stop could leave transition work | Immediate suspended-document transitions plus paused hidden loops (`panel.js:142`, `panel.css:129`) | Zero running animations while hidden |
| Shortcut fade grouped with non-footer selectors failed editor-footer regression guard | Target `#shortcut` for fade; footer layout stays scoped to `body>footer` (`panel.css:74`) | Preserves lineup editor click behavior and passes the guard |
| Screenshot virtual time did not reliably advance compositor motion | Real foreground headless Chromium via native CDP (`tools/overlay_motion_review.cjs:89`) | Actual animation completion, interruption and tracing checks |

## Verification and verdict

- Required Python command: **54 tests passed** using
  `C:/Program Files/Odoo 19.0.20260402/python/python.exe` (`python` is absent from PATH).
- Required Node scenarios: **preview, profiles, opacity, settings, layout, close passed**.
- `node tools/overlay_preview.cjs --check`: **7 renderers / 10 themes passed**.
- `node tools/overlay_preview.cjs --sync-themes`: regenerated tokens from the
  main app, including its newer status tokens; all theme checks rerun successfully.
- `node tools/overlay_motion_review.cjs`: standard/reduced motion passed;
  mid-transition tool and shell reversal, persistent dock focus, settled
  untransformed text, ten-theme opacity endpoints, Pro idle suppression, hidden
  document/shell suspension and bounded dock loops verified in real Chromium.
- Steady-state Chromium trace over 1.5 seconds: **0 Layout / 0 Paint events**.
  This verifies no recurring main-thread layout/paint from the trails, not a
  hardware-specific FPS budget in CS2.
- Dark, daylight, compact and settings screenshots generated with
  `node tools/overlay_preview.cjs --neon` and visually inspected. Local ignored
  artifacts: `docs/overlay/preview/shell/glass-neon-*.png`.
- `git diff --check` passed. Python source and Save-button behavior unchanged.

**Approve within the owner's explicit brief.** No remaining motion-code blockers.
Native Windows acrylic over the live game, perceived brightness, and real GPU
cost still need the owner's in-game feel check. For that check, watch the first
300 ms after opening and interrupt it near 60 ms; the dock should lead, the
windows should arrive as one short wave, and closing should complete at 120 ms.
The browser previews use original synthetic scenery and do not simulate native
Windows blur. No commits, publication or other worktree edits were performed.
