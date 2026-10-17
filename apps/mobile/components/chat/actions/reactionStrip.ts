const FIRST_IOS_MAJOR_WITHOUT_AUXILIARY_PREVIEW = 26;

export interface ReactionStripPlatform {
  readonly os: string;
  readonly version: string | number;
}

export const supportsReactionStrip = ({ os, version }: ReactionStripPlatform) =>
  os === "ios" && Number.parseInt(String(version), 10) < FIRST_IOS_MAJOR_WITHOUT_AUXILIARY_PREVIEW;
