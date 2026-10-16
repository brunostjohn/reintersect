import type { BadgeAttrs, IconName } from "#isomorphic/blockUi/index.ts";
import type { ToneRole } from "./types.ts";
import { m } from "@reintersect/copy/messages";

export type ToneGlyph = "info" | "circle-check" | "triangle-alert" | "octagon-alert";

export type ToneInkToken =
  | "toneNeutralInk"
  | "toneInfoInk"
  | "toneSuccessInk"
  | "toneWarningInk"
  | "toneDangerInk";

export type ToneFillToken = "mutedForeground" | "info" | "success" | "warning" | "destructive";

export interface TonePresentation {
  readonly role: ToneRole;
  readonly glyph: ToneGlyph | undefined;
  readonly word: (() => string) | undefined;
  readonly ink: ToneInkToken;
  readonly fill: ToneFillToken;
}

export type ChipGlyph =
  | { readonly kind: "none" }
  | { readonly kind: "tone"; readonly glyph: ToneGlyph }
  | { readonly kind: "icon"; readonly name: IconName }
  | { readonly kind: "swatch"; readonly color: string };

export interface ToneSpokenOptions {
  readonly label: string;
  readonly role: ToneRole;
}

export const TONE_ROLES = {
  neutral: {
    role: "neutral",
    glyph: undefined,
    word: undefined,
    ink: "toneNeutralInk",
    fill: "mutedForeground",
  },
  info: {
    role: "info",
    glyph: "info",
    word: m.integration_blocks_data_tone_info,
    ink: "toneInfoInk",
    fill: "info",
  },
  success: {
    role: "success",
    glyph: "circle-check",
    word: m.integration_blocks_data_tone_success,
    ink: "toneSuccessInk",
    fill: "success",
  },
  warning: {
    role: "warning",
    glyph: "triangle-alert",
    word: m.integration_blocks_data_tone_warning,
    ink: "toneWarningInk",
    fill: "warning",
  },
  danger: {
    role: "danger",
    glyph: "octagon-alert",
    word: m.integration_blocks_data_tone_danger,
    ink: "toneDangerInk",
    fill: "destructive",
  },
} as const satisfies { readonly [Role in ToneRole]: TonePresentation };

const NO_GLYPH: ChipGlyph = { kind: "none" };

export const toneSpoken = ({ label, role }: ToneSpokenOptions) => {
  const { word } = TONE_ROLES[role];

  return word === undefined
    ? label
    : m.integration_blocks_data_tone_spoken({ label, tone: word() });
};

export const badgeChipGlyph = (badge: BadgeAttrs): ChipGlyph => {
  if (badge.swatch !== undefined) return { kind: "swatch", color: badge.swatch };

  const glyph = badge.tone === undefined ? undefined : TONE_ROLES[badge.tone].glyph;

  if (glyph !== undefined) return { kind: "tone", glyph };
  if (badge.icon !== undefined) return { kind: "icon", name: badge.icon };

  return NO_GLYPH;
};
