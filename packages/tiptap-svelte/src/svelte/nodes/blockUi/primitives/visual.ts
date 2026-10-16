import type { SpacingRole } from "@reintersect/tiptap/isomorphic/blockUiView";

export const BLOCK_UI_TYPE = {
  blockTitle: "text-base font-semibold leading-[22px]",
  sectionTitle: "text-sm font-semibold leading-5",
  label: "text-sm font-medium leading-5",
  body: "text-sm font-normal leading-[21px]",
  meta: "text-[13px] font-normal leading-[18px] text-tone-neutral",
  caption: "text-xs font-medium leading-4",
  metricValue: "text-2xl font-semibold leading-[30px] tabular-nums",
} as const;

export type BlockUiTypeRole = keyof typeof BLOCK_UI_TYPE;

export const BLOCK_UI_SPACE_CLASS = {
  none: "mt-0",
  tight: "mt-2",
  flow: "mt-3",
  group: "mt-6",
} as const satisfies { readonly [Role in SpacingRole]: string };

export const BLOCK_UI_FLOW_CLASS = "flex min-w-0 flex-col";

export const BLOCK_UI_FOCUS_RING_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

export const BLOCK_UI_INSET_FOCUS_RING_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";

export const BLOCK_UI_SURFACE_RING_CLASS =
  "ring-2 ring-[color:var(--thread-surface,hsl(var(--background)))]";

export const BLOCK_UI_INLINE_MARKS_CLASS = [
  "[&_a:not([class])]:rounded-sm [&_a:not([class])]:text-tone-info [&_a:not([class])]:underline [&_a:not([class])]:decoration-tone-info/50 [&_a:not([class])]:underline-offset-2",
  "[&_a:not([class]):hover]:decoration-tone-info [&_a:not([class]):focus-visible]:outline-none [&_a:not([class]):focus-visible]:ring-2 [&_a:not([class]):focus-visible]:ring-ring/60",
  "[&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:border [&_:not(pre)>code]:border-card-foreground/10 [&_:not(pre)>code]:bg-muted/60 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-px [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.875em] [&_:not(pre)>code]:not-italic [&_:not(pre)>code]:box-decoration-clone",
  "[&_strong]:font-semibold",
].join(" ");
