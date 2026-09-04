import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";

export interface WorkspacePalette {
  readonly primary: string;
  readonly secondary: string;
  readonly tertiary: string;
}

const HEX_CHANNEL = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const PALETTE_STRIDE = 2;
const WHITE = "#ffffff";
const BLACK = "#000000";
const VIOLET_GLOW = "#e9d5ff";
const VIOLET_MID = "#a855f7";
const VIOLET_DEEP = "#7c3aed";
const PEACH_LIGHT = "#fdba74";
const PEACH_DEEP = "#ea580c";
const PINK_LIGHT = "#f9a8d4";
const PINK_DEEP = "#db2777";
const LAVENDER_LIGHT = "#c4b5fd";
const MINT_LIGHT = "#a7f3d0";
const MINT_DEEP = "#059669";

const channels = (hex: string) => {
  const match = HEX_CHANNEL.exec(hex);

  return match === null
    ? ([0, 0, 0] as const)
    : ([
        Number.parseInt(match[1] ?? "0", 16),
        Number.parseInt(match[2] ?? "0", 16),
        Number.parseInt(match[3] ?? "0", 16),
      ] as const);
};

const toHex = (value: number) =>
  Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, "0");

export const mixHex = (from: string, to: string, amount: number) => {
  const a = channels(from);
  const b = channels(to);

  return `#${toHex(a[0] + (b[0] - a[0]) * amount)}${toHex(a[1] + (b[1] - a[1]) * amount)}${toHex(a[2] + (b[2] - a[2]) * amount)}`;
};

export const workspacePalette = (id: string): WorkspacePalette => {
  const hash = Math.abs(stringHash(id));

  return {
    primary: getColor(DEFAULT_COLORS, hash),
    secondary: getColor(DEFAULT_COLORS, hash + PALETTE_STRIDE),
    tertiary: getColor(DEFAULT_COLORS, hash + PALETTE_STRIDE * 2),
  };
};

export interface TextWash {
  readonly base: readonly [string, string, string, string];
  readonly orbit: readonly [string, string];
}

export const textWash = (palette: WorkspacePalette, theme: "light" | "dark"): TextWash =>
  theme === "dark"
    ? {
        base: [PEACH_LIGHT, PINK_LIGHT, LAVENDER_LIGHT, MINT_LIGHT],
        orbit: [VIOLET_GLOW, mixHex(palette.primary, WHITE, 0.55)],
      }
    : {
        base: [PEACH_DEEP, PINK_DEEP, VIOLET_DEEP, MINT_DEEP],
        orbit: [VIOLET_MID, mixHex(palette.primary, BLACK, 0.15)],
      };
