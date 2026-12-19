# Prism step 11: collapsed preset picker

Local implementation on `codex/liquid-glass`, unchanged HEAD `74b22a2` (Claude's step-10 commit). No staging, commits or publication. Claude owns the Python suite and local commit. Existing untracked concept previews are preserved.

## Change

- `cs2cfg/web/index.html`, profile rail only: a stable disclosure button shows the current SVG and plain profile name. Click/tap, Enter, Space or ArrowDown opens the original three-radio picker. Arrows/Home/End browse without applying; Enter/Space or a click selects using the existing `chooseIntent`/`applyProfile` path and collapses. Selecting the current preset closes without another apply. Escape, outside pointer, focus leaving, or a 280ms pointer-leave grace period collapse it. Re-entry cancels the grace period; touch leave events do not dismiss. Focus returns to the pill for selection/Escape/pointer dismissal and remains on an outside control after focus dismissal.
- `cs2cfg/web/assets/prism/header.css`: the 156px resting pill and original expanded rail occupy the same reserved centre track. One glass surface changes its transform; labels/icons stay unscaled. Header items and content never move. Step-10 6px preset gaps, 10px chevron gutter, equal padding and the measured 2px bubble inset are retained. All material/ink comes from existing theme tokens.
- Existing details menu, taglines, verification caption, live announcement, preview and every deep link remain. The chevron is reachable in the expanded state. Native disclosure `aria-expanded`/`aria-controls`, radio roles/`aria-checked`, roving focus and inert hidden choices preserve correct semantics; existing workspace/tab `aria-selected` behavior is untouched. Every picker icon uses the existing delayed/focus glass tooltip.
- No backend, preference schema, dependency, new asset directory or packaging changes. The existing `assets/prism/*` datas entry covers the stylesheet. Source audit verifies every byte outside the profile controller is unchanged in index.html.

## Verification

New picker verification passes **2178 unique assertions / 0 failed**, zero browser errors, all ten themes at **600, 640, 700, 760, 820, 1000, 1100, 1300 and 1440px**. The core phase has 2175 checks and the final completion phase 198, with repeated names resolved to their latest result. Raw phases are retained in `build/step11-core-checks.json` and `step11-completion-checks.json`; `step11-checks.json` consolidates them. After the core run, the picker-specific hidden-window transition reset was strengthened alongside the keyboard reset, and selection focus was deferred to the next task so intent painting and the shared click-dismiss handler finish before the new explanation appears. The completion phase repeats all interactions against these final guards; geometry is unchanged.

**26 distinct behavioral Node harnesses pass / 0 remaining failures**: the new picker check, all 23 prior `check_*.cjs` scripts, the Prism shell (**88**) and full component harness (**319**). This includes workbench, home, FACEIT/stats, graphics, inventory, Controls, Script Builder, Fix It, setup/aim, all earlier Prism steps and connection/server checks. `build/step11-regressions.json` records the 25 older harness results; the new picker result is separate. Initial spacing verification passed the complete layout matrix, then its hover fixture waited outside longer than the new 280ms dismissal grace. Removing that extra fixture wait preserves the assertion: the interaction rerun passes **451/451**, and the combined spacing matrix has **4087 unique passes / 0 failures**. Initial **24 pass / 1 fail** regression results and the initial failed hover assertion remain in `step11-regressions-initial.json` and `step11-segments-initial-checks.json`; the corrected interaction phase is `step11-segments-rerun-checks.json`. The regression runner restored its 30 generated, previously clean tracked PNG/WebM files to task-start bytes.

All **74** dark/day 2x PNGs are fully decoded, dimension checked and visually reviewed, including four collapsed/expanded crops, eight transition-frame crops, Play/Stats/every Advanced workspace, NVIDIA, gear and every gear subsection. Eleven full-screen review sheets and `step11-decoded.json`/`step11-visual-review.json` record the review. Four settled 1.2s Play/Stats/Advanced/gear traces each show **0 Layout, 0 Paint and 0 running animations**. Source audit passes: **69 decoded web files, zero emojis, 43 JavaScript files plus six inline script bodies compile**; packaging, review-tool AST and diff checks pass.

The production-page fixture serves synthetic HTTP replies only. It covers disclosure/selection, native keyboard and touch input, outside/Escape/focus/leave dismissal, cancelled leave timers, retained details/caption, hover/focus explanations, exact bubble alignment, resize, hidden lifecycle, reduced motion, rapid reversals and header/content rectangles sampled throughout the transition. Additional assertions verify one existing apply request per new selection, no apply on re-selection and bounded transform/opacity properties. Full production pages are captured at 1440x900 / deviceScaleFactor 2; close-ups retain that 2x scale. Frozen actual CSS-transition frames at 60/120ms support visual motion review.

Older header, motion and spacing fixtures now explicitly open the picker before addressing its hidden controls. The all-icon spacing sweep excludes inert choices. Original feature/spacing assertions remain. Initial new-test issues (sampling a resize before it settled; synthetic pointerdown targeted at Document rather than an Element) were corrected without suppressing browser-error gates. Two real implementation issues found during verification were fixed: synchronous focus loss while transferring inert state, and a more-specific expanded style overriding instant keyboard transitions.

Reproduction:

```powershell
node tools/check_prism_picker.cjs
node tools/prism_picker_regressions.cjs
node tools/prism_picker_audit.cjs
& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_picker_review.py
git diff --check
```

`PRISM_PICKER_COMPLETION=1` repeats the interaction/property/capture phase without the theme/width loop. Raw core and completion JSONs are retained; the final consolidated result uses the latest repeated check and all unique names. Regression runner restores only its generated, previously clean tracked PNG/WebM artifacts to task-start bytes.

## Motion review

Occasional profile changes justify spatial consistency and state indication. One glass surface leads; the whole choice strip appears together with no stagger. Other header items are static because the picker lives within its reserved track. Existing Prism `--ease-out` is reused; CSS transitions retarget automatically from the displayed frame. No permanent promotion, idle loop, per-frame JS or animated layout properties are introduced. Keyboard state changes are immediate; reduced motion changes the geometry immediately with only the short content fade.

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| Glass surface | Lead | 0ms | 180ms | Horizontal scale | Carries the state boundary in the fixed centre track |
| Choice strip | Support | 0ms | 180ms enter / 125ms exit | Opacity | Together with the surface; all choices available immediately |
| Selected label/icon | Support | 0ms | 125ms | Opacity | Replaces the strip without scaling text |
| Remaining header and content | Static | — | — | None | Stable reading and hit targets |

| Before | After | Why |
| --- | --- | --- |
| Inert transfer could synchronously blur and re-close | Resolve outside-focus dismissal in a microtask | Complete the internal focus handoff before checking outside focus |
| Expanded selector overrode the keyboard transition reset | Picker-specific keyboard reset wins specificity | Immediate keyboard response, matching PrismMotion |
| Focus restoration raced intent painting and shared click-dismiss cleanup | Restore selected-pill focus in the next task, with outside-focus/lifecycle guards | The focused icon explains the newly selected profile |

Verdict: **Approve**. Bounded compositor properties, reversals, reduced motion, immediate keyboard behavior and the frozen-frame renders pass review. The label and icons remain unscaled throughout the expansion/contraction. Native Windows/WebView/GPU frame pacing and live-CS2 acceptance remain owner verification; headless fixtures do not establish device frame pacing.

## Handoff

Step 11 is complete locally and uncommitted on `codex/liquid-glass`, unchanged HEAD `74b22a22598611dfc37aed99817f9c085fd24d93`. No known implementation break remains. Claude: review this report/diff, run the Python application suite and make the local step-11 commit. Build artifacts are locally ignored: explicitly include desired `build/step11-*` artifacts in that local commit. The manifest records source hashes, all 74 PNG paths/dimensions/hashes and final validation counts. Edy: native WebView/CS2 acceptance remains. Stop after step 11. No publication is authorized. Delivery to the owner's existing Claude session remains local/unacknowledged until it reads `docs/AGENT_UPDATES.md`; no exposed direct tool identifies that session. No task server or background monitor remains.
