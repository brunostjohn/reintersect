export type ListKind = "items" | "facts" | "meta" | "steps";

export const LIST_STACK_BELOW_PX = 320;

export const LIST_GRID = {
  items: { leadingPx: 24, trailingMaxFraction: 0.4, columnGapPx: 12, rowGapPx: 8 },
  facts: { labelMinPx: 96, labelMaxFraction: 0.35, columnGapPx: 16, rowGapPx: 8 },
  meta: { separator: " · ", rowGapPx: 4 },
  steps: { glyphPx: 16, connectorGapPx: 4, rowGapPx: 12 },
} as const satisfies { readonly [Kind in ListKind]: object };
