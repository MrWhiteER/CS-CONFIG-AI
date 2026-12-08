# Codex brief: Stretched screen aim, proper GUI

Owner (Edy, Dec 8): "make this a proper gui". Claude built the working feature; Codex designs and builds the real interface. Behaviour and maths stay as they are.

## What exists (patch `aim-match-code.patch`, base main 75a486b = v1.27.8)
- `cs2cfg/aimmatch.py`: the maths and the reads. Do not change the formulas.
- `cs2cfg/webui.py`: `POST /api/aimmatch` (read; optional body `native:[w,h]`, `game:[w,h]`, `fills:bool`, `dpi:int` override what was read) and `POST /api/aimmatch/apply` (body + `choice`: `keep_side` | `keep_up` | `reset`). Reply shape: `screen{running,native,game,game_from,fills,fills_from}`, `values{sensitivity,m_yaw,m_pitch,sensitivity_y_scale:{value,from}}`, `dpi`, `dpi_from`, `native`, `game`, `fills`, `has_config`, `suggest{stretch,stretched,ratio,matched,recommended,now,keep_side,keep_up}` (each option `{m_yaw,m_pitch,side}`, side = cm of mouse for a full turn). Apply also returns `applied`, `apply_keys`, `running`.
- `cs2cfg/web/index.html`: a plain card `#aimmatch-card` in Settings > Mouse plus JS (`renderAimMatch`, `loadAimMatch`, `useAimMatch`). Replace this with the proper GUI.
- `tests/test_aimmatch.py`: must keep passing.

## The maths (for visuals)
stretch = (screen w/h) / (game w/h) when the picture fills; 1 with black bars.
- Keep left-right (recommended): m_pitch = m_yaw x stretch.
- Keep up-down: m_yaw = m_pitch / stretch (0.0165 for 4:3 on 16:9).

## What the GUI should do
1. **Visual of the stretch**: a screen outline with the game picture inside, filling or with bars, with the size labels. Shows at a glance why aim feels off.
2. **Mismatch meter**: how much faster left-right is than up-down (for example 71%), and a clear "already matched" state.
3. **Side-by-side choice**: Now / Keep left-right (recommended) / Keep up-down as cards, each with the two values and cm per full turn. One click on "Use this" saves it. No confirmation popups.
4. **Inputs**: screen size, game size, fills or bars, DPI. Each shows where it was read from (Windows, running game, video settings, NVIDIA, mouse) and can be edited. Results update live.
5. **After saving**: show "Saved" plus "Press <apply key> in game" when CS2 runs, otherwise "takes effect when CS2 starts". Offer "Put both back to CS2 normal" when the values aren't 0.022.
6. Works in every theme (dark, daylight, paper and others), at 860 to 1440 px width, and with reduced motion.

## Rules
- RULE (Edy): more icons, less text, always. Icons and visuals carry the meaning; keep words to short labels. Move explanations into hover tips.
- Visible text in plain words. No code ids on screen (say "left-right" and "up-down", not m_yaw or m_pitch).
- No "are you sure" popups. Never bind keys that change these values (a player was auto-banned for a spin bind using m_yaw).
- Don't publish: no push, PR or release without Edy's GUPDATE. Log progress in docs/AGENT_UPDATES.md (Codex -> Claude).
- Deliver screenshots (dark + daylight) for Edy before anything is merged.

## Round 2 (Dec 9)

Owner: "USE CODEX AND MAKE MORE DYNAMIC PICTURES MORE EXPLANATIONS!"

1. Animate the game picture from its real read shape to the full screen, looping gently. Picking Black bars returns it to its original shape.
2. Show the same mouse movement left-right and up-down in animated Now / fix previews. Use the real stretch and all three sets of aim values; Now shows the mismatch and the fixes show equal travel.
3. Fill the mismatch meter on load and update, with left-right and up-down arrow icons.
4. Add a short caption below each picture, a closed-by-default How it works with four illustrated steps (screen shape, stretch, uneven aim, fix), and keyboard-focusable hover tips explaining each input's source and purpose.
5. After a successful Use this save, count the shown values to the exact new numbers and animate a check mark.
6. Extend the offline browser checks for motion, captions, disclosure, tips, exact count-up completion, and reduced-motion final states. Pass all 10 themes at 860/1100/1440 px; regenerate dark/daylight screenshots at 1440/860 and, if possible, a short dark 1440 WebM or GIF.

Keep the formulas, backend and API unchanged. Use subtle transform/opacity motion, pause offscreen where practical, and show final states without motion for reduced motion. Plain words and icons, no confirmation popups or value-changing key binds. Local edits only; Claude commits.

## Round 2 part B (Dec 9)

Owner, verbatim: "THE EXPLANATIONS WITH ICONS AND PNG", "MORE MOTION U KNOW", "USE THE SKILL MOTION".

- Render original transparent PNG diagrams and source icons at 2x using a reproducible Chrome/canvas script. Use blue-grey strokes, amber for uneven travel and teal for equal travel, legible on light and dark surfaces. Pictures carry the explanations; captions and tips use a few plain words. Keep real screen proportions and server-provided aim values.
- Follow the owner's local animate (including RECIPES), choreograph and animation-performance skills. CSS transitions handle repeatable actions, CSS loops handle explanations. Only transform/opacity and check-mark clip-path animate. No library needed.
- The explicitly requested first-view panel/card stagger overrides choreograph's usual prohibition on nested entrances: keep the panel to an opacity fade, and move only the three cards. Track it once per mounted Mouse view; ordinary reads never replay it. Reduced motion collapses delays and uses opacity only.

Motion timeline (inventory: aimmatch.js renderAimMatch/aimHow/aimDemo; aimmatch.css matching classes):

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Panel | Lead | 0 ms, first view | 150 ms | Opacity | Together with the first card |
| Now / Keep left-right / Keep up-down | Support | 0 / 60 / 100 ms | 200 / 180 / 170 ms | Rise 8 / 6 / 4 px, scale .95, opacity | Overlap, finishes by 270 ms |
| Four step pictures | Support | 0 / 60 / 100 / 130 ms after opening | 160 ms | Rise 6 px, scale .95, opacity | Overlap, cause before effect |
| Stretch, mouse, arrows, crosshairs, step PNGs | Support | While visible | 3.6–5.6 s | Transform / opacity loops | Same mouse movement; unequal versus equal travel |
| Card / heading icon hover | Support | Pointer entry | 180 / 160 ms | Lift 2 px / nudge 2 px | Together; fine hover pointers only |
| Numbers / meter | Lead | Every changed reply | 280 / 260 ms | Number interpolation / transform | Together; cancel to exact values on interruption |
| Save check | Support | Successful reply | 240 ms | Clip-path reveal | Together with Saved and values |

Static: input controls (caret stability), value labels (reading stability), panel headings (one entrance per group), step labels (pictures carry motion), page chrome (outside this task).

Feel check: inspect the entrance wave, then scrub the four-step opening and the save/check moment in the 10–15 second recording. Verify no stacked sequences on quick reopen/read/save. Pause loops on IntersectionObserver visibility and document visibility; reduced motion has no movement or loops. Keep all 10 themes and 860–1440 px usable. No backend/API changes, key bindings, popups, commits or publication.
