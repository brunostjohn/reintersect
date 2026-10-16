import type { SpacingRole } from "@reintersect/tiptap/isomorphic/blockUiView";

export type BlockTypeRole =
  | "blockTitle"
  | "sectionTitle"
  | "label"
  | "body"
  | "meta"
  | "caption"
  | "metricValue";

export const BLOCK_UI_TYPE = {
  blockTitle: "text-base font-semibold leading-[22px] text-foreground",
  sectionTitle: "text-sm font-semibold leading-5 text-foreground",
  label: "text-sm font-medium leading-5 text-foreground",
  body: "text-sm leading-[21px] text-foreground",
  meta: "text-[13px] leading-[18px] text-tone-neutral",
  caption: "text-xs font-medium leading-4",
  metricValue: "text-2xl font-semibold leading-[30px] tracking-tight tabular-nums text-foreground",
} as const satisfies { readonly [Role in BlockTypeRole]: string };

export const BLOCK_UI_SPACE_CLASS = {
  none: "mt-0",
  tight: "mt-2",
  flow: "mt-3",
  group: "mt-6",
} as const satisfies { readonly [Role in SpacingRole]: string };

export const BLOCK_UI_GLYPH_PX = {
  blockTitle: 8.6,
  sectionTitle: 7.6,
  label: 7.4,
  body: 7.2,
  meta: 6.7,
  caption: 6.4,
  metricValue: 13.5,
} as const satisfies { readonly [Role in BlockTypeRole]: number };

export const CLAMP_SURELY_OVER = 1.2;

export const CLAMP_SURELY_UNDER = 0.8;
