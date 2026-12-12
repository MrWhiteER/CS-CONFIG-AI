# Step 1 motion review

Scope: only `concepts/shared/concept.js`, `concepts/shared/concept.css` and the three layout CSS files. Reviewed with the owner's animate, choreograph, animation-performance and review-animations skills, including the animate tab-indicator recipe and review STANDARDS. Production animation behavior is outside this preview.

Source anchors: `concepts/shared/concept.js:116` (page selection), `:138` (interruptible bubble), `:192` (keyboard), `:208` (setup sequence), `:229` (real Stats decoration); `concepts/shared/concept.css:82` (finite scenes), `:101` (pointer gating), `:104` (reduced motion).

## Timeline / inventory

| Element | Role | Starts | Duration | Driver / properties | Relationship and purpose |
| --- | --- | --- | --- | --- | --- |
| Selected glass bubble | Lead | Pointer tab selection, 0 ms | 500 ms spring | WAAPI, transform | Spatial continuity; physical mass 1 / stiffness 100 / damping 10, sampled into a finite settle window. Requested spring uses the standards' documented 0.5 s spring exception. |
| Bubble stretch | Support | With travel | Same settle window | Same WAAPI transform samples | Together with travel; up to 12% elongation, clipped to its strip. |
| New page | Static | Immediately | None | Instant visibility | No view stagger or delayed interaction on frequently visited tabs. |
| Button / icon feedback | Support | Pointer hover or press | 160 ms release; 100 ms press | CSS transform | Feedback; 1 px lift, small icon movement, scale .97 on press. Hover requires a fine pointer. Keyboard actions skip spatial feedback. |
| Pointer sheen | Decoration | Pointer movement | Event driven, no idle loop | Separate highlight layer transform; 160 ms opacity | Indicates the glass surface. Does not transform or filter text, graphs or readings. |
| Setup part icons | Support | Demonstration advances | Three 300 ms sample stages | Class change | Picture → NVIDIA → Aim shows causal order. Restart token cancels a previous sequence. No backend action implied. |
| Mini-scene sketch | Lead within preview | Hover / focus | At most 5 s | CSS transform / opacity | Explanation placeholder for the later original in-game option scenes. Stops on pointer/focus exit, offscreen, hidden document, or timeout. |

Readings, typography, background glass shapes, and table rows stay still: they are data or decoration, and do not need an attention loop. The page swap and controls remain immediately interactive. Reduced motion replaces bubble travel with a 160 ms opacity fade, removes movement and preview loops, and collapses choreography.

## Findings and corrections

| Before | After | Why |
| --- | --- | --- |
| Shipping Stats entrance/draw keyframes replayed on render | Disabled in the isolated concept | Frequent data/tab updates should not keep performing entrances. |
| Sampling all lazy image decodes could wait indefinitely | Only visible images, eager loading and a bounded decode wait | A hidden image must not block capture or navigation. |
| Spring could overshoot outside its glass track | Track clips the bubble; only the bubble transforms | Keeps the stretch contained and avoids moving labels. |
| A reversal could restart at zero velocity | Read presentation transform and carry velocity from previous samples | A rapid second selection retargets the object already in flight. |
| Keyboard clicks could squish the button | Pointer modality gates press transforms; keyboard selection is instant | Repeated keyboard actions stay immediate. |
| First idle trace included closing the gear | Wait for close paint before measuring steady idle | Distinguishes a one-time state-change paint from an idle loop. |

## Verdict

**Approve for concept review.** Transform/opacity drive the added motion; blur, saturation, shadows, radii and geometry remain static. No perpetual rAF loop, animated inherited custom property, animated blur, `transition: all`, or animation library is added. Actual bubble frames are captured in the three strips; automated checks cover in-flight reversal, reduced-motion properties, theme surfaces, panel structure, and viewport fit.

Final run: **141 checks passed**, no browser exceptions, all 10 theme surfaces per concept, standard/reduced motion and an actual in-flight reversal. All 21 PNGs decoded: 18 at 2880 × 1800, three strips at 2880 × 660. All 18 screens and all three strips were visually inspected. After settling, each concept recorded **0 Layout / 0 Paint / 0 running animations** over 1.2 s. Details: `preview/capture-report.json`.

These are headless Chrome checks, not proof of 60 fps on a native WebView or weaker GPU. Before building the pick, feel-check bubble reversal/settle in the visible app and check the cost of large glass surfaces on the owner's hardware. Final scene choreography, real setup results, native app performance and sound design belong to Step 2 after selection.
