# Design brief: Whitman Associates

Rolled 2026-12-16 by lead-gen-demo/scripts/design-roll.mjs (seed 3275912987). Demo number 2 in this machine's history.

| Axis | Pick | What it means |
|---|---|---|
| Layout archetype | `map-list` | Leaflet map with OpenStreetMap tiles (attribution shown) beside the list; hover or select in either highlights both; record below the map. |
| Surface | `cool` | Cool light-grey ground, white list area, ink rules. |
| Density | `standard` | Rows about 42 px, 13.5 to 14 px text. |
| Grade treatment | `meter` | Thin horizontal meter of the 0-100 score with the letter beside it. |
| Figures | `sentence` | A single sentence of counts under the title, numbers in the display face. |
| Detail view | `split` | Persistent pane beside the list. |
| Charts | `small-multiples` | Small multiples of leads per day by source on the Sources tab. |
| Corner radius | `2` | 2 px corners. |
| Signature element | `why-now-large` | The why-now sentence set large in the display face at the top of the record. |
| Fallback type | `Libre Caslon Text / Work Sans` | Caslon for headings, Work Sans for UI. |

## Apply it

1. Pull the client's fonts and colors from their site (references/design.md, section 2). They replace the fallback type and tint the surface. Log each value in DESIGN-AUDIT.md.
2. Rewrite web/view.js for the `map-list` archetype. web/core.js stays as it is.
3. Write app.css tokens first (ink, text, muted, accent, accent-ink, rules, surfaces, fonts, radius 2 px, row height for `standard`), then components.
4. Spend boldness only on the signature element: The why-now sentence set large in the display face at the top of the record.
5. Run slop-check, render at 1440, 1100 and 390 px, run impeccable critique, fix, look again.

If the brief fights the client's brand or the user's request, the brand and the request win. Note the override in DESIGN-AUDIT.md.
