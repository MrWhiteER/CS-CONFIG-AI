# Prism Step 12 — main 1.27.13 / 1.27.14 integration

Local implementation on `codex/liquid-glass`, based on Claude's merge `30e0cd1`. No staging, commit or publication. Claude owns the Python application suite and local commit. Stop after this step.

Workshop retains its map-first flow, search, ordered favorites, Utility/5v5/uploaded modes, every setting, linked Controls profiles, key jobs and session start/stop. The existing API contract is unchanged. API-provided emoji icons and difficulty/side glyphs are replaced by semantic SVGs or plain choice names. Upload is keyboard accessible; request locking and focus restoration prevent overlapping edits. Unchanged session replies leave the DOM alone; hidden windows stop following sessions and release key capture.

All thirteen old/new deep links remain available. Workshop occupies the seventh-destination Advanced strip between Scripts and Files; the shared bubble, manual keyboard activation, explanations, equal gutters and compact/wrapped geometry are retained. Existing Prism harness screen lists now cover Workshop.

Stats retains loading-screen banners and logo fallbacks, inline FACEIT/CS2 lobbies, encounters, replay duels, rivals, avatars, fixed server-side site openers and the player page. New surfaces use Prism material, themed ink and spacing. Duel tables scroll within the lobby at narrow widths. Rivals have Steam/check-site buttons; avatar/name controls align. The player sheet uses the native top layer, focus containment/return, inert background and guarded asynchronous replies. Prism supplies one delayed hover/focus tooltip; the old tooltip remains only for isolated non-Prism consumers. Match-follow timers stop while hidden.

The brightness offer retains Save/Keep old, once-per-change behavior and settling-file retries. Its card uses glass and clears the bottom navigation. The separate 380×196 desktop window reads the saved palette and reuses Prism icons/tooltips/material. Its palette tokens are checked against the full app for every theme. No backend or packaging configuration change is necessary: no new asset directory was created, and existing `prism/*` and `brightness/*` datas globs cover the assets.

The icon sweep also replaces merged Script Builder shift/stop/weapon controls, the CSS skull, and older text-presentation play triangles. The decoded audit covers JS escapes and numeric HTML entities, emoji presentation, variation/join/keycap markers and pictographic controls. Trademark scrubber text and external-arrow inputs converted to SVG are classified separately.

Production files: `index.html`, `workshop.js`, `brightness.html`; `assets/prism/{icons.js,components.js,tooltips.js,integration.css,popup-themes.css}`; `assets/faceit/{dashboard.js,dashboard.css}`; `assets/brightness/{offer.js,offer.css}`. The full spacing trace also caught an older unconditional `assets/home/server-lock.js` poll repaint; identical replies now skip rendering, while changed replies still render (three new checks in `check_server_ping_widget.cjs`). Checks/capture work is in `tools/prism_merge_*`, `check_prism_merge.cjs`, `check_workshop_workspace.cjs`, `check_release_browser.cjs` and the existing Prism harnesses.

Validation results and the final source/capture manifest are in `build/step12-{checks,regressions,manifest,decoded}.json`. All browser APIs are fixture replies: no real CS2 launch, settings write, replay download or site opening is performed. The full-page fixture uses the production HTML, scripts, styles and native CDP input. Native Windows/WebView/GPU/live-CS2 acceptance remains Edy's check.

Every delivered main capture is `build/step12-<screen>-{dark,day}.png`, rendered at 1440×900, device scale 2 (2880×1800 PNG). Screens include Workshop maps/search/modes/upload/settings/keys/session, Stats overview/rivals/insights/duels/player/explanations, Play, Advanced, Graphics, Controls, Scripts, Builder, Files, Fix It, Inventory, Skins, gear and brightness/explanations. Build output remains locally ignored; Claude must explicitly include desired Step 12 artifacts in the local commit.

Motion review:

| Before | After | Why |
| --- | --- | --- |
| Workshop hover transforms without pointer gating | Shared finite press and icon feedback | Avoid touch hover and continuous work |
| Stats layout-grid/width tween, looping arrow nudge | One 180ms content entrance, immediate space removal on close, finite arrow transform | No repeated child entrance or animated layout |
| Player sheet could be clipped by the rounded frame | Top-layer sheet with a 220ms transform and 180ms backdrop opacity | One moving lead carries static contents |
| Brightness keyframe exit used ease-in | Retargetable 180ms enter / 100ms exit, strong existing ease-out | Prompt, interruptible feedback |
| Duplicate instant Stats explanation | Existing delayed native top-layer glass tooltip | One explanation, keyboard reachable, ten palettes |

| Element | Role | Starts | Duration | Properties | Relationship |
| --- | --- | --- | --- | --- | --- |
| Advanced selection bubble | Lead | Selection | Existing 260ms bounded spring | Transform | Shared across the strip |
| Match contents | Lead | Open | 180ms | Transform/opacity | Contents arrive together |
| Player sheet | Lead | Open/close | 220ms | Transform | Carries all player contents |
| Player backdrop | Decoration | Open/close | 180ms | Opacity | Together with sheet |
| Brightness offer | Lead | New offer / answer | 180ms / 100ms | Transform/opacity | Carries actions and values |

No item stagger, animated reading values, looping decorative icons or animated shadows were added. Keyboard actions are instant. Reduced motion removes movement, while hidden-window handling cancels work. Browser idle traces and final checks are recorded in the JSON artifacts; native frame pacing cannot be established by headless Chrome. Verdict: approve after the recorded final checks and visual review; native feel remains owner verification.
