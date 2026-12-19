# Liquid glass rebuild, round 4 (for Codex)
Owner: Edy. Codex designs, animates and builds the UI. Claude supplies facts and wires the backend. Base: main v1.27.12. UI: cs2cfg/web/index.html, cs2cfg/web/workbench.js, cs2cfg/web/assets/. Theme tokens must keep all 10 themes working.
## Standing rules (every screen)
- Full rebuild, not a theme. iOS-style liquid glass on every button, slider, toggle, card, panel: backdrop blur + saturation, bright specular top edge, soft inner shadow, light that shifts with pointer. Text stays crisp.
- A glass bubble slides between tabs (and segments inside a page), spring motion, stretches while moving. Same bubble for every tab strip and segmented control.
- Icons over text, always. Short plain labels only where an icon is unclear.
- Animation everywhere: icons animate on hover/press/active, tools animate in, buttons squish. Interruptible, 60 fps, transform/opacity only, idle = zero paint, honour reduced motion.
- No "are you sure" popups.
- Icon tooltips (Edy, Dec 12): hovering ANY icon shows a short plain-words explanation of what it means: glass tooltip, appears after a short delay, animates in, also shows on keyboard focus, themed for all 10 themes. Applies app-wide, to every step.
- No emojis (Edy, Dec 14): no emoji anywhere in the UI. Use proper drawn SVG icons, theme-colored for all 10 themes, each with its plain-words hover tooltip. Replace any emoji already in the app, step 1 work included.
## Structure: 12 tabs become 2 (+ gear)
Today: Launcher, Stats, Inventory, All Skins, CS2 Settings, Controls, Scripts, Script Builder, Files, Graphics, Fix It, Settings.
- Play (home): launch, profile rail, live gauges, Simple settings.
- Stats: FACEIT stats, Inventory, All Skins as glass sub-segments.
- Gear (corner icon): app Settings, Simple/Advanced switch, sounds.
- Advanced (only when Advanced is on): CS2 Settings, Graphics+NVIDIA, Controls, Scripts+Script Builder, Files, Fix It.
Simple mode (default) shows only Play + Stats + gear. Nothing is deleted; old data-tab ids stay as deep-link targets.
## Simple settings (on Play)
- One big glass "Auto setup" button with Competitive/Balanced/Quality. Backend (Claude, separate branch): POST /api/quicksetup {intent} -> {ok, parts:[{part:"picture"|"nvidia"|"aim", ok, skipped?, text}]}. Show the 3 parts as icons filling in one by one.
- A few big toggles for the most-used CS2 options, each with a preview clip up to 5 s showing what it changes in-game. Original animated scenes (SVG/canvas/WebGL or webm), not Valve footage. Play on hover/focus.
- Pref ui_mode ("simple"|"advanced") via /api/prefs.
## Sounds (on/off in gear)
Neon/electric/energetic synth sounds: click on buttons, tiny tick on typing, big sound on game launch. Reuse the Web Audio approach of cs2cfg/web/assets/overlay/sounds.js. Prefs: ui_sounds, ui_sound_typing, ui_sound_launch, ui_sound_volume (0-100).
## Script builder preview
A professionally drawn, original animated character (no stick figure, no Valve agent) acting out the bind, e.g. crouch + shoot while Mouse 1 held. Rigged 2D (SVG bones or sprites); map +duck, +attack, +jump, +speed, slots, throws to poses.
## Process
1. 2-3 concepts as screenshots. Edy picks. 2. Build the pick in steps. 3. No pushes/PRs/merges until Edy's GUPDATE.
