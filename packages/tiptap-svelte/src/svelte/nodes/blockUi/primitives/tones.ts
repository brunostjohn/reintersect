import type {
  ToneFillToken,
  ToneInkToken,
  ToneRole,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { TONE_ROLES } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Record } from "effect";

export interface ToneClasses {
  readonly ink: string;
  readonly fill: string;
  readonly soft: string;
}

const INK_CLASS = {
  toneNeutralInk: "text-tone-neutral",
  toneInfoInk: "text-tone-info",
  toneSuccessInk: "text-tone-success",
  toneWarningInk: "text-tone-warning",
  toneDangerInk: "text-tone-danger",
} as const satisfies { readonly [Token in ToneInkToken]: string };

const FILL_CLASS = {
  mutedForeground: "bg-muted-foreground",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
} as const satisfies { readonly [Token in ToneFillToken]: string };

const SOFT_CLASS = {
  mutedForeground: "bg-foreground/[0.06]",
  info: "bg-info/10",
  success: "bg-success/10",
  warning: "bg-warning/10",
  destructive: "bg-destructive/10",
} as const satisfies { readonly [Token in ToneFillToken]: string };

export const TONE_CLASSES: { readonly [Role in ToneRole]: ToneClasses } = Record.map(
  TONE_ROLES,
  ({ ink, fill }) => ({ ink: INK_CLASS[ink], fill: FILL_CLASS[fill], soft: SOFT_CLASS[fill] }),
);

export const NEUTRAL_CHIP_TEXT_CLASS = "text-foreground/80";

export const TILE_SURFACE_CLASS = "bg-foreground/[0.04]";
