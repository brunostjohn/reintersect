import type { PassportTheme } from "#types.ts";

export interface MapTheme {
  readonly ground: string;
  readonly fg: string;
  readonly secondary: string;
  readonly hairline: string;
  readonly grey: string;
  readonly faint: string;
  readonly yours: string;
  readonly soft: string;
  readonly yoursText: string;
  readonly faceStops: readonly [string, string, string, string];
}

export const LABEL_FONT_FAMILY = '"Geist Variable", ui-sans-serif, system-ui, sans-serif';

export const MONO_FONT_FAMILY = '"Geist Mono Variable", ui-monospace, monospace';

export const PASSPORT_THEMES: Record<PassportTheme, MapTheme> = {
  light: {
    ground: "#ffffff",
    fg: "#09090b",
    secondary: "#71717a",
    hairline: "#e4e4e7",
    grey: "#a1a1aa",
    faint: "#d4d4d8",
    yours: "#773aed",
    soft: "#c2b5fd",
    yoursText: "#5b2bc0",
    faceStops: ["#09090b", "#3b1d84", "#773aed", "#ffffff"],
  },
  dark: {
    ground: "#0c0c0e",
    fg: "#fafafa",
    secondary: "#a1a1aa",
    hairline: "#27272a",
    grey: "#5b5b63",
    faint: "#3a3a40",
    yours: "#9068f7",
    soft: "#c2b5fd",
    yoursText: "#c2b5fd",
    faceStops: ["#0c0c0e", "#3b1d84", "#9068f7", "#e9e4ff"],
  },
};

// i18n-ignore: canvas font shorthand
export const mapFont = (weight: number, px: number) => `${weight} ${px}px ${LABEL_FONT_FAMILY}`;

// i18n-ignore: canvas font shorthand
export const mapMono = (weight: number, px: number) => `${weight} ${px}px ${MONO_FONT_FAMILY}`;
