import type { ITheme, Terminal } from "@xterm/xterm";

export type TerminalScheme = "light" | "dark";

interface ApplyTerminalThemeOptions {
  readonly terminal: Terminal;
  readonly node: HTMLElement;
  readonly applied: string | undefined;
}

interface TerminalAnsiColors {
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
}

interface TerminalPalette {
  foreground: string;
  background: string;
  selection: string;
  selectionInactive: string;
  ansi: TerminalAnsiColors;
}

interface TerminalSurface {
  background: string;
  scheme: TerminalScheme;
}

interface ColorChannels {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

interface TerminalFontReflowOptions {
  readonly terminal: Pick<Terminal, "options">;
  readonly reflow: () => void;
}

// i18n-ignore: CSS font family name, not copy
const TERMINAL_FONT_FACE = "'Geist Mono Variable'";

export const TERMINAL_FONT_FAMILY = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, ${TERMINAL_FONT_FACE}, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace`;
export const TERMINAL_SURFACE_ALPHA_THRESHOLD = 0.5;
export const TERMINAL_DARK_LUMINANCE_THRESHOLD = 0.35;

const SRGB_LINEAR_CHANNEL_THRESHOLD = 0.039_28;
const HEX_COLOR_PATTERN = /^#(?<digits>[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;
const RGB_COMMA_PATTERN =
  /^rgba?\(\s*(?<red>\d+(?:\.\d+)?)\s*,\s*(?<green>\d+(?:\.\d+)?)\s*,\s*(?<blue>\d+(?:\.\d+)?)\s*(?:,\s*(?<alpha>\d*\.?\d+)\s*)?\)$/iu;
const RGB_SPACE_PATTERN =
  /^rgba?\(\s*(?<red>\d+(?:\.\d+)?)\s+(?<green>\d+(?:\.\d+)?)\s+(?<blue>\d+(?:\.\d+)?)\s*(?:\/\s*(?<alpha>\d*\.?\d+)\s*)?\)$/iu;

export const TERMINAL_ANSI_PALETTE = Object.freeze({
  light: {
    foreground: "#27272a",
    background: "#ffffff",
    selection: "rgba(24, 24, 27, 0.18)",
    selectionInactive: "rgba(24, 24, 27, 0.1)",
    ansi: {
      black: "#27272a",
      red: "#dc2626",
      green: "#15803d",
      yellow: "#a16207",
      blue: "#2563eb",
      magenta: "#9333ea",
      cyan: "#0e7490",
      white: "#71717a",
      brightBlack: "#52525b",
      brightRed: "#b91c1c",
      brightGreen: "#166534",
      brightYellow: "#854d0e",
      brightBlue: "#1d4ed8",
      brightMagenta: "#7e22ce",
      brightCyan: "#155e75",
      brightWhite: "#3f3f46",
    },
  },
  dark: {
    foreground: "#f4f4f5",
    background: "#18181b",
    selection: "rgba(255, 255, 255, 0.28)",
    selectionInactive: "rgba(255, 255, 255, 0.16)",
    ansi: {
      black: "#18181b",
      red: "#fca5a5",
      green: "#6ee7b7",
      yellow: "#fde68a",
      blue: "#93c5fd",
      magenta: "#d8b4fe",
      cyan: "#67e8f9",
      white: "#e4e4e7",
      brightBlack: "#71717a",
      brightRed: "#fecaca",
      brightGreen: "#a7f3d0",
      brightYellow: "#fef3c7",
      brightBlue: "#bfdbfe",
      brightMagenta: "#e9d5ff",
      brightCyan: "#a5f3fc",
      brightWhite: "#fafafa",
    },
  },
}) satisfies Record<TerminalScheme, TerminalPalette>;

const DEFAULT_TERMINAL_SURFACE: TerminalSurface = {
  background: TERMINAL_ANSI_PALETTE.dark.background,
  scheme: "dark",
};

export const toXtermColor = (value: string) => {
  const color = value.trim();
  if (HEX_COLOR_PATTERN.test(color) || RGB_COMMA_PATTERN.test(color)) return color;

  const spaced = RGB_SPACE_PATTERN.exec(color)?.groups;
  if (!spaced) return undefined;

  const { red, green, blue, alpha } = spaced;

  return alpha ? `rgba(${red}, ${green}, ${blue}, ${alpha})` : `rgb(${red}, ${green}, ${blue})`;
};

const expandHexDigits = (digits: string) => {
  if (digits.length > 4) return digits.match(/.{2}/gu) ?? [];

  return digits.split("").map((digit) => `${digit}${digit}`);
};

const readChannels = (color: string) => {
  const hex = HEX_COLOR_PATTERN.exec(color)?.groups;
  if (hex) {
    const [red = 0, green = 0, blue = 0, alpha = 255] = expandHexDigits(hex.digits).map((pair) =>
      Number.parseInt(pair, 16),
    );

    return { red, green, blue, alpha: alpha / 255 };
  }

  const rgb = RGB_COMMA_PATTERN.exec(color)?.groups;
  if (!rgb) return undefined;

  return {
    red: Number(rgb.red),
    green: Number(rgb.green),
    blue: Number(rgb.blue),
    alpha: rgb.alpha ? Number(rgb.alpha) : 1,
  };
};

const toLinearChannel = (channel: number) => {
  const normalized = channel / 255;
  if (normalized <= SRGB_LINEAR_CHANNEL_THRESHOLD) return normalized / 12.92;

  return ((normalized + 0.055) / 1.055) ** 2.4;
};

const toScheme = (channels: ColorChannels): TerminalScheme => {
  const luminance =
    0.2126 * toLinearChannel(channels.red) +
    0.7152 * toLinearChannel(channels.green) +
    0.0722 * toLinearChannel(channels.blue);

  if (luminance < TERMINAL_DARK_LUMINANCE_THRESHOLD) return "dark";

  return "light";
};

const toAncestorChain = (element: HTMLElement | null): readonly HTMLElement[] =>
  element ? [element, ...toAncestorChain(element.parentElement)] : [];

export const resolveTerminalSurface = (node: HTMLElement) => {
  for (const element of toAncestorChain(node)) {
    const color = toXtermColor(getComputedStyle(element).backgroundColor);
    const channels = color ? readChannels(color) : undefined;

    if (color && channels && channels.alpha >= TERMINAL_SURFACE_ALPHA_THRESHOLD) {
      return { background: color, scheme: toScheme(channels) };
    }
  }

  return undefined;
};

export const resolveTerminalScheme = (node: HTMLElement) =>
  resolveTerminalSurface(node)?.scheme ?? DEFAULT_TERMINAL_SURFACE.scheme;

export const resolveTerminalTheme = (node: HTMLElement) => {
  const surface = resolveTerminalSurface(node) ?? DEFAULT_TERMINAL_SURFACE;
  const palette = TERMINAL_ANSI_PALETTE[surface.scheme];
  const foreground = toXtermColor(getComputedStyle(node).color) ?? palette.foreground;

  return {
    ...palette.ansi,
    background: surface.background,
    foreground,
    cursor: foreground,
    cursorAccent: surface.background,
    selectionBackground: palette.selection,
    selectionInactiveBackground: palette.selectionInactive,
  } satisfies ITheme;
};

export const applyTerminalTheme = ({ terminal, node, applied }: ApplyTerminalThemeOptions) => {
  const theme = resolveTerminalTheme(node);
  const signature = `${resolveTerminalScheme(node)}|${theme.background}|${theme.foreground}`;
  if (signature !== applied) terminal.options.theme = theme;

  return signature;
};

export const reflowWhenTerminalFontLoads = ({ terminal, reflow }: TerminalFontReflowOptions) => {
  // i18n-ignore: CSS font shorthand, not copy
  const font = `${terminal.options.fontSize}px ${TERMINAL_FONT_FACE}`;

  if (!("fonts" in document) || document.fonts.check(font)) return { dispose: () => undefined };

  const { fonts } = document;
  const remeasure = () => {
    if (!fonts.check(font)) return;

    fonts.removeEventListener("loadingdone", remeasure);
    terminal.options.fontFamily = "monospace";
    terminal.options.fontFamily = TERMINAL_FONT_FAMILY;
    reflow();
  };

  fonts.addEventListener("loadingdone", remeasure);

  return { dispose: () => fonts.removeEventListener("loadingdone", remeasure) };
};
