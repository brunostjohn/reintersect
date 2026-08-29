# Vendored: border-beam (pulse-inner, pulse-outside)

Upstream: https://github.com/Jakubantalik/Libraries — `packages/border-beam`, npm `border-beam@1.4.0`,
MIT (see `LICENSE`). Site: https://beam.jakubantalik.com

The published package exposes a single bundled React entry point, so `styles.ts` and `pulseDriver.ts`
cannot be imported from it. They are framework-free string builders and a shared rAF loop, so they
are copied here and driven by `../BorderBeam.svelte`, a port of upstream `src/BorderBeam.tsx`.

## How this copy was produced

- `pulseDriver.ts` — upstream `src/pulseDriver.ts`, verbatim.
- `types.ts` — upstream `src/types.ts` minus the React-only `BorderBeamProps`.
- `styles.ts` — upstream `src/styles.ts` reduced to the two pulse code paths by keeping only
  these line ranges of the 2162-line original, in order:

  | Lines | Contents |
  | --- | --- |
  | 1–128 | imports, `sizePresets`, `sizeThemePresets` |
  | 138–206 | `colorPalettes` |
  | 669–1052 | the whole pulse section: types, `PULSE_*` tables, gradient helpers, `@property` registrations, oscillators, `GenerateStylesOptions`, `generateBeamCSS` |
  | 1542–1875 | `generatePulseInnerVariantCSS` and `generatePulseOuterVariantCSS` |

  Dropped: the deprecated `themeColors` alias (129–137), the `sm`/`md`/`line` palettes and their
  helpers (207–668), `generateSmallVariantCSS` and `generateBorderVariantCSS` (1053–1541), and
  `generateLineVariantCSS` onward (1876–2162). `generateBeamCSS` keeps its size dispatch but only
  for the two sizes that survive, so its `line`/`sm`/border branches are gone.

Nothing here is reformatted: `biome.jsonc` excludes `**/borderBeam/vendor` from the scanner so these
files stay byte-comparable to upstream.

## Re-vendoring

Download the three files and reapply the line-range trim and the `generateBeamCSS` edit above; there
is no formatting step. The typecheck fails loudly on anything the trim
removed by mistake, and `BorderBeam.test.ts` covers the wrapper.
