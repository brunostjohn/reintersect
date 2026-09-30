import type { EmailPalette, EmailScale, EmailTone, EmailTypeStep } from "#types";

export const EMAIL_FONT_STACK =
  "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif";

export const EMAIL_FONT_WEIGHTS = [400, 500, 600] as const;

export const EMAIL_COLUMN_WIDTH = 560;

export const EMAIL_POSTAL_ADDRESS =
  "Reintersect, Inc. 28 Geary St, STE 650, Suite #534, San Francisco, CA 94108, United States";

export const EMAIL_BRAND_NAME = "Reintersect";

export const EMAIL_HOME_URL = "https://reintersect.com";

export const EMAIL_BRAND_ASSETS = {
  wordtext: { width: 105, height: 18 },
  mark: { width: 38, height: 40 },
} as const;

export const EMAIL_LIGHT: EmailPalette = {
  background: "#ffffff",
  ink: "#09090b",
  soft: "#3f3f46",
  muted: "#71717a",
  hairline: "#e4e4e7",
  underline: "#d4d4d8",
};

export const EMAIL_DARK: EmailPalette = {
  background: "#09090b",
  ink: "#fafafa",
  soft: "#d4d4d8",
  muted: "#a1a1aa",
  hairline: "#27272a",
  underline: "#52525b",
};

export const EMAIL_SIGNAL = { rest: "#773aed", hover: "#6828d9", text: "#ffffff" } as const;

export const EMAIL_TONE_CLASS: Readonly<Record<EmailTone, string>> = {
  ink: "em-ink",
  soft: "em-soft",
  muted: "em-muted",
};

const MSO_EXACT_LINE_HEIGHT = { msoLineHeightRule: "exactly" };

export const typeStyle = ({ size, line, weight, tracking }: EmailTypeStep) => ({
  ...MSO_EXACT_LINE_HEIGHT,
  fontFamily: EMAIL_FONT_STACK,
  fontSize: `${size}px`,
  lineHeight: `${line}px`,
  fontWeight: weight,
  letterSpacing: tracking,
});

export const EMAIL_SCALE: EmailScale = {
  display: { size: 30, line: 38, weight: 600, tracking: "-0.025em" },
  title: { size: 19, line: 28, weight: 600, tracking: "-0.015em" },
  body: { size: 17, line: 28, weight: 400 },
  meta: { size: 15, line: 24, weight: 400 },
  fine: { size: 13, line: 20, weight: 400 },
  code: { size: 34, line: 42, weight: 600, tracking: "0.16em" },
  button: { size: 16, weight: 500, padY: 14, padX: 24 },
  actionGap: 24,
  quoteInset: 18,
  gutter: { top: 48, side: 32, bottom: 56 },
  spacing: { none: 0, tight: 6, block: 22, section: 44 },
};
