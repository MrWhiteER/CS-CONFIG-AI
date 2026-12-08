# Overlay look: liquid glass + neon (brief for Codex)

Owner (Edy, Dec 9): overlay must look like iPhone liquid glass, soft; nicely
animated, more neon and energetic, "like TRON". Game stays visible behind,
dimmed and soft (like the Steam overlay). More icons, less text.

## Already done by Claude (branch claude/project-thread-9832wb)
- Real see-through window: `cs2cfg/overlay/glass.py` (DWM blur-behind for
  per-pixel alpha; Win11 acrylic backdrop / Win10 accent blur). Setting
  `overlay_glass` (default on), `overlay_dim_game` = page dim.
- `body.glass` class on the panel page; base glass cards at the end of
  `cs2cfg/web/assets/overlay/panel.css`. No blurred text-shadows (sharp text).
- No Save buttons: Settings tool saves on change, Profiles applies on pick,
  lineup editor saves when you leave it (✓ button / Esc).

## What Codex designs and builds (visual only)
1. Liquid glass cards: frosted fill, bright 1px top edge highlight, soft
   inner glow, 18px radius, light refraction gradient. Keep text crisp: no
   `filter`/blur on text, no text-shadow with blur radius.
2. TRON neon: cyan (#2ef3ff) + magenta/violet accent lines, glowing edges on
   the active window and dock, thin light-trail lines. Respect themes.css.
3. Animation (CSS/WAAPI only, GPU friendly: transform/opacity):
   - open: dock slides up, cards scale 0.96 -> 1 with a neon edge sweep
     (~220 ms), staggered 30 ms;
   - close: reverse in 120 ms (panel.py fades at 120 ms; keep in sync);
   - hover: edge glow brightens; pressed dock icon pulses once;
   - idle: very slow light trail along the dock border (no constant
     repaint of big areas). `prefers-reduced-motion` turns all of it off.
4. Icons over words: dock and window heads icon-first, labels short.
5. Budget: panel open costs no more than now; nothing animates while hidden
   (`body:not(.active)` pauses everything).

Motion (motion.so) connector here is read-only, so animation is built in
CSS. Preview with `node tools/overlay_preview.cjs`; screenshots dark and
daylight; then owner picks.
