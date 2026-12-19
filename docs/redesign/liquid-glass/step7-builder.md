# Prism step 7: Script Builder character

Local batch on `codex/liquid-glass`, base
`1d78d74ca73682e1378317177a13549a2585a414` (Claude's step-6 commit).
No staging, commits, pushes, PRs, merges, tags or releases. Python suite and the
local commit belong to Claude; native WebView/CS2 acceptance belongs to Edy.

## Built

`index.html` loads existing-folder `assets/prism/builder.css` / `builder.js` and
mounts one persistent preview in the builder's right-hand panel. The compact
header leaves the character and controls visible at 1440x900. The original step
picker, generated/explained/file views, key capture, saved scripts, validation,
save path and Script debugger remain intact. `workbench.js` and Python are unchanged.

Sera is an original, hand-drawn, faceted field courier: modeled face and hair,
earpiece, fitted technical jacket, utility pockets, articulated trousers, knee
pads and boots. Fifteen SVG bones form shoulder/elbow/wrist and hip/knee/ankle
chains, with a separate torso/head and five original equipment layers. Skin and
hair use fixed natural colors; clothing, edges, stage and props use the existing
ten theme palettes. No external illustration, Valve character, game texture,
footage, sprite download or stick figure.

| Builder command | Illustrated action |
| --- | --- |
| `+duck` | Lowered pelvis, bent hips/knees, planted boots, forward torso |
| `+attack` | Weapon recoil/knife motion; rifle muzzle flash |
| `+attack2` | Raised secondary-aim pose; alternate knife stroke; grenade windup |
| `+jump` | One airborne arc and landing |
| `+speed`, `+sprint` | Slower gait when combined with movement |
| `+forward`, `+back`, `+left`, `+right`, legacy moveleft/moveright | Directional travel and gait |
| `slot1` / `slot2` / `slot3` / `slot4` / `slot5` | Primary / secondary / knife / grenade / bomb |
| `use weapon_*` for supported grenades/C4, `lastinv` | Equipment changes and previous-item return |
| Grenade attack release, `throw`, `throwgrenade` | Overhand or short projectile arc |
| `+use` | Reaching toward an illustrated interaction panel |
| `+reload`, `reload` | Magazine-hand and tilted-weapon pose |
| `+lookatweapon`, `lookatweapon`, `inspect` | Raised and rotated inspection pose |

The preview reads the current catalogue commands for selected steps. It splits
command lists without treating quoted chat as commands, recognizes only known
actions, and never executes user code or sends input/API requests. Actions without
a character representation are named as text details. Hand-edited config lines
disable visual execution and direct the user to the existing Script debugger.

Press, hold, toggle, next-target shift, held-modifier shift and release-only binds
are supported. Releasing a hold first clears held actions, then applies release
steps. Discrete equipment sequences show their intermediate items; simultaneous
held actions share a key-down. This is an illustration, not a simulation of game
physics or server acceptance. Existing CS2 multiple-input limits remain enforced
by the unchanged backend checks, including combinations the character can draw.

No new asset directory: `cs2cfg.spec` already includes `assets/prism/*`.
`motion.js` and `tooltips.js` exclude the illustrated scene from icon hydration;
the Reset SVG uses the shared plain-words glass hover/focus tooltip in all themes.

## Motion timeline

Purpose: an explicit, occasional explanation requested by the owner. Keyboard
input operates the demonstration itself; focus and ordinary builder shortcuts
are not delayed. Character movement is separate from UI feedback.

| Element | Role | Starts / duration | Motion | Relationship |
| --- | --- | --- | --- | --- |
| Pose bones | Lead | Input / 200 ms | Transform, existing ease-out token | Torso carries head and arms; hips carry legs |
| Equipment | Support | Selection / 125 ms | Opacity | Together with hand pose |
| Recoil and flash | Lead/support | Physical hold / 240 ms cycles | Transform/opacity | Flash lands with recoil; ends on release |
| Walking/running | Lead | Physical hold / 1,200 or 700 ms cycles | Joint rotation and small travel | Legs and root share a gait |
| Jump | Lead | Press / 700 ms | Vertical transform | One arc, then grounded pose |
| Grenade | Lead | Attack release / 850 ms | Transform/opacity | Flight follows windup |
| Release blend | Support | Interruption / 125 ms | Visible transform/opacity to rest | Retargets the interrupted frame |
| Discrete commands | Lead | In order / 180 ms spacing | Equipment/pose changes | Readable order; timers cancel on reset |

Physically held fire/movement continue until release. Toggle demonstrations are
finite and retain their state/pose afterward. Stage, labels, controls and config
text stay fixed while the character acts. No animation rAF, interval, inherited
animation variable, layout-property tween or permanent will-change hint.

Navigation, offscreen, document hide, window blur, pointer cancellation, Escape,
reset and bind edits clear active inputs and jobs. A check-result rerender preserves
the rig, focus and native pointer capture. Reduced motion shows meaningful poses
without movement and clears active timelines/queues. Multi-pointer interference
and modifier key-up after focus moves to the target are covered.

## Motion review

| Before | After | Why |
| --- | --- | --- |
| Re-render detached an actively held button | Restore persistent focus/capture in `builder.js:215` | Checks cannot drop a held preview |
| Canceling a jump/recoil snapped to rest | Sample visible effect once and blend back in `builder.js:77` | Smooth, interruptible release |
| Supporting hand floated above the prop | Shoulder/elbow pose corrected in `builder.js:93` | Connected, credible silhouette |
| Full-width copy and stage pushed controls below the frame | Compact header and stage in `builder.css:2` | Initial controls remain visible |
| A finite fire sample stopped before physical release | Input-gated sustained motion in `builder.js:93` | Act out the whole hold; no loop at rest |
| Multiple equipment commands jumped to the last prop | Cancelable ordered sequence in `builder.js:164` | Show what each command changes |

Performance: only transforms and opacity animate; computed style is sampled once
per interruption. Idle has no job or timer. Native GPU frame pacing still requires
a Windows/WebView recording; GPU-disabled headless Chrome does not establish native
60 fps. Accessibility: explicit controls, status live region, illustrated scene
description, themed hover/focus explanation, reduced-motion stills. Decision:
**Approve** for the scoped motion, subject to native feel verification.

## Verification and screenshots

Exact final results: `build/step7-regressions.json`, `build/step7-checks.json`,
`build/step7-manifest.json`, `build/step7-decoded.json`, `build/step7-validation.json`.

- **22 behavioral Node harnesses passed / 0 failed; 6,496 checks plus the
  full-page first-run boot gate.** Earlier regressions: 6,234; builder: 262.
  Includes every check_*.cjs, shell 88, components 319, and all ten themes at
  1440, 1024 and 720 pixels in the new builder matrix.
- No production browser exceptions. Settled builder trace: 1.2 seconds,
  **0 Layout / 0 Paint / 0 running animations**, no rig timers/jobs.
- Source audit: 68 decoded web files, **0 emojis**; 39 shipped/helper JS files
  and six inline bodies compile. Packaging and `git diff --check` pass.
- 56 final screenshots fully decoded at 2880x1800; sixteen review sheets.
  The regression runner restored its 30 changed, previously clean tracked artifacts.
- Initial native-capture loss was fixed. Synthetic Escape target and prop-layer
  selectors were corrected to test real controls/layers; browser-error and visual
  state assertions were retained. No known feature or motion failure remains.

Reproduce with Node (no npm packages):

```powershell
node tools/prism_builder_regressions.cjs
node tools/check_prism_builder.cjs
node tools/prism_builder_audit.cjs
& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_builder_review.py
```

The Python command only decodes/collates screenshots; it does not run Claude's
test suite. HTTP is a full-production-page synthetic fixture; no live settings,
driver operation, game launch or real input was performed. The regression runner
restores only generated tracked PNG/WebM files that were clean at task start.
No assertions in earlier feature harnesses were removed or relaxed.

56 PNGs at 1440x900 CSS pixels / deviceScaleFactor 2 (2880x1800 decoded):

- `build/step7-builder-{dark,day}.png`
- `build/step7-builder-{crouch-shoot,aim,jump,walk,back,left,right,pistol,knife,grenade,bomb,use,reload,inspect,release,throw}-{dark,day}.png`
- `build/step7-builder-{tooltip,reduced,debugger}-{dark,day}.png`
- `build/step7-builder-motion-{000,060,120,200}-{dark,day}.png`
- `build/step7-{play,stats,advanced,gear}-{dark,day}.png`

Sixteen review sheets include full screens and detailed pose crops. Earlier
concept previews remain untouched. Build artifacts retain their existing local
ignore; Claude must explicitly include desired artifacts in the local commit.
Existing Claude-session delivery remains local/unacknowledged until that session
reads AGENT_UPDATES.md. No background monitoring or task server is left running.
