# Prism step 10: spacing between glass controls

Local implementation on `codex/liquid-glass`, unchanged HEAD `617d110` (Claude's step-9 commit). No staging, commits or publication. Claude owns the Python suite and local commit. Existing untracked concept previews are preserved.

## Change

The header's direct presets had no flex gap, and compact breakpoints reduced the centre track to 158–200px. The old bubble measured rounded `offsetWidth`/`offsetLeft` values and assumed a fixed 4px track inset.

- `assets/prism/header.css`: **6px** between the three presets, **10px** before the chevron, **6px** padding on every side. The toolbar remains **80px** high and uses equal side tracks around a centred picker. The centre is 260px at 1440, 236px at 1300/1150, 224px at 1000, 212px at 820–621 and adapts further below 620px. Compact telemetry/actions release space without removing controls. The existing long-reading test caught a clipped `100%` value in 36px chips; the affected compact chips are now 40px wide and the centre/left gutters are balanced to fit them.
- `index.html`, profile rail only: measure actual button rectangles, position the bubble **2px inside every edge**, preserve fractional geometry and sample the currently displayed transform before interrupting an animation. Resize cancels the old flight and aligns immediately. Selection, keyboard behavior, original ids, profile application and popup handlers remain intact.
- `assets/prism/shell.css`: consistent **6px gaps and padding** for all Prism strips, including quick intents, bottom navigation, Stats/Advanced sub-segments and workspace mode.
- `assets/prism/components.css`: shared launch/settings strips, Stats sources, keyboard focus mode, review/history filters, subtabs, mouse choices and related small groups receive the missing gutters. Theme cards retain their 9px gap and gain equal 6px padding. The three-way hardware bias thumb includes the new gutters in its width and translation. Physical keyboard keys retain their spatial keyboard layout.

All surfaces use existing theme tokens; no asset folder, dependency, backend, preference schema or packaging change. The existing `assets/prism/*` datas entry packages the changed stylesheets.

## Verification

Final results: **25 distinct behavioral Node harnesses passed / 0 failed** (all 22 previous `check_*.cjs` commands, the shell, full-page components and the new segment harness). The initial regression batch caught compact telemetry clipping; the unchanged header harness passed **840/840** after the real CSS fix. The results JSON retains both header attempts. Shell **88/88**, components **319/319**, prior gap **6863/6863**, Controls **2868/2868**, motion **190/190**, Simple **443/443**, sounds **222/222**, Auto setup **155/155** and builder **262/262** pass. Other feature harnesses also pass; exact commands/results are in `step10-regressions.json`.

New Step 10 verification passes **4,637 distinct assertions / 0 failed**. All **56** dark/day PNGs are fully decoded and visually reviewed, including both picker crops and nine review sheets. Four settled 1.2s Play/Stats/Advanced/gear traces each show **0 Layout, 0 Paint, 0 running animations**. No production browser exceptions. `git diff --check` and Python AST validation of the review tool pass; Python application tests remain Claude's responsibility.

Results are recorded in `build/step10-checks.json`, `step10-regressions.json`, `step10-manifest.json` and `step10-decoded.json`. Source validation passes: **69 decoded web sources, zero emojis; 39 JavaScript files and six inline script bodies compile**. All markup and handlers outside the profile rail are byte-identical to HEAD.

The new production-page harness uses synthetic HTTP responses only. It measures preset gaps, equal padding, exact bubble insets, header centring/height/hit testing, track separation and overflow across all ten themes at **600, 640, 700, 760, 1000, 1150, 1300 and 1440px**, plus breakpoint neighbours. It checks all existing workspaces and shared groups at the five main app widths, settled segment bubbles, bias thumb geometry, interrupted selection, resize during flight, reduced motion, keyboard selection and glass icon explanations. It captures every workspace, NVIDIA and every gear subsection in both palettes.

The first new matrix caught a harness timing assumption: a settings spring could still be moving when a fixed sleep expired under browser load. The settled-position check now waits for the actual animation's completion. Separate frame samples continue to assert interruption continuity and in-flight containment. A completion-only probe used a nonexistent `loadStats` helper; it now uses the existing `loadDemos().then(loadFaceit)` refresh path. The corrected interaction/completion run also explicitly selects NVIDIA and requires visible bias bounds before measuring; a test-only `this-pc` misroute was corrected. The fixture's original bias index is restored before capture. No production fix was needed for these test-driver issues, and no prior feature assertion or selector was removed or relaxed.

The core matrix's **4,031 passing assertions** and corrected completion run's **451 passing assertions** are retained in `step10-matrix-checks.json` and `step10-interaction-checks.json`. Production files did not change between those two runs. After the real compact `100%` text regression was fixed, **1,347 additional assertions passed** through all ten themes at 600/640/700/750/760/761/800/820/821px and the breakpoint neighbours. This is retained in `step10-compact-checks.json`. The final consolidated result has **4,637 unique check names**, retaining the latest result for repeated checks and all final screenshots/traces. The 1440px screenshot geometry is unaffected by that compact-only correction.

`PRISM_SEGMENTS_INTERACTIONS_ONLY=1` reproduces the supplemental phase; the default command runs the full matrix and interaction checks. `PRISM_SEGMENTS_WIDTHS` and `PRISM_SEGMENTS_LAYOUT_ONLY=1` support targeted breakpoint re-verification without replacing captures.

Reproduction:

```powershell
node tools/check_prism_segments.cjs
node tools/prism_segments_regressions.cjs
& 'C:/Program Files/Odoo 19.0.20260402/python/python.exe' tools/prism_segments_review.py
node tools/prism_segments_audit.cjs
git diff --check
```

For a source-only audit, set `PRISM_SEGMENTS_SOURCE_ONLY=1`. `PRISM_NO_CAPTURE=1` runs browser verification without replacing PNGs. The regression runner saves previously clean tracked PNG/WebM bytes before running older capture-producing checks and restores only the artifacts it generated.

## Motion review

The bubble is the only moving element changed by this step. Its purpose is state indication and spatial continuity during occasional pointer selection. The existing Web Animations helper supplies the existing `--ease-out` token and a **260ms transform-only** transition; reduced motion uses an 80ms opacity change, and keyboard selection is immediate. Static gutters, track padding, chevron separation and header columns do not animate. There is no stagger or added idle work.

| Before | After | Why |
| --- | --- | --- |
| Retarget from the previous destination | Sample displayed transform before cancelling | Rapid selection continues from the visible frame |
| Rounded offsets and fixed 4px inset | Fractional button rectangles and 2px breathing room | Equal alignment across presets and responsive widths |

| Element | Role | Starts | Duration | Motion | Relationship |
| --- | --- | --- | --- | --- | --- |
| `.pd-slider` | Lead | Selection, 0ms | Up to 260ms | Transform | One selection gesture; retarget from displayed frame |
| Group, buttons, gaps, chevron | Static | — | — | None added | They anchor the moving selection |

Resize places the bubble immediately. Code and browser frame review establish continuity/containment; native Windows/WebView/GPU feel remains owner acceptance. No additional movement was added to icons or surfaces.

Motion verdict: **Approve**. `index.html:9147` samples the displayed frame, `:9155` places the fractional inset geometry, and `:9159` uses transform-only motion with the existing timing/easing. Interruption, resize, reduced motion and keyboard paths pass; no motion performance finding remains in this diff.

## Artifacts and handoff

Full renders: `docs/redesign/liquid-glass/build/step10-*-{dark,day}.png`, **1440×900 CSS pixels at deviceScaleFactor 2** (2880×1800 PNG). Exact picker crops: `step10-picker-dark.png` and `step10-picker-day.png`, at the same 2x scale. Contact sheets are `step10-review-*.png`.

The build directory remains ignored locally; Claude must explicitly include the desired artifacts when making the local commit. Review this report and the diff, run Python application tests, then make the local step-10 commit as the owner requested. Existing Claude-session delivery remains local/unacknowledged until that session reads the log. No task server or background monitoring should remain after handoff. Native CS2 behavior is not established by the synthetic browser checks.
