/// <reference types="jest" />

import type { ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ThemeScheme } from "@reintersect/ui-react-native/theme";
import { TONE_ROLES } from "@reintersect/tiptap/isomorphic/blockUiView";
import { hslToRgb, THEME } from "@reintersect/ui-react-native/theme";
import { Array, Order } from "effect";

type Rgb = readonly [number, number, number];

const RGB_CHANNELS = /\d+(\.\d+)?/gu;

const TEXT_MIN = 4.5;

const TILE_ALPHA = 0.04;

const NEUTRAL_SOFT_ALPHA = 0.06;

const TONE_SOFT_ALPHA = 0.1;

const SCHEMES: ReadonlyArray<ThemeScheme> = ["light", "dark"];

const ROLES: ReadonlyArray<ToneRole> = ["neutral", "info", "success", "warning", "danger"];

const rgbOf = (hsl: string): Rgb => {
  const [red = 0, green = 0, blue = 0] = Array.map(
    hslToRgb(hsl).match(RGB_CHANNELS) ?? [],
    (channel) => Number.parseFloat(channel),
  );

  return [red, green, blue];
};

const over = (top: Rgb, alpha: number, bottom: Rgb): Rgb => [
  top[0] * alpha + bottom[0] * (1 - alpha),
  top[1] * alpha + bottom[1] * (1 - alpha),
  top[2] * alpha + bottom[2] * (1 - alpha),
];

const linear = (channel: number) => {
  const unit = channel / 255;

  return unit <= 0.040_45 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};

const luminance = ([red, green, blue]: Rgb) =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

const contrast = (first: Rgb, second: Rgb) => {
  const [dark, light] = Array.sort([luminance(first), luminance(second)], Order.number);

  return (light + 0.05) / (dark + 0.05);
};

const surfacesOf = (scheme: ThemeScheme, role: ToneRole) => {
  const theme = THEME[scheme];
  const page = rgbOf(theme.background);
  const foreground = rgbOf(theme.foreground);
  const soft =
    role === "neutral"
      ? over(foreground, NEUTRAL_SOFT_ALPHA, page)
      : over(rgbOf(theme[TONE_ROLES[role].fill]), TONE_SOFT_ALPHA, page);

  return { page, tile: over(foreground, TILE_ALPHA, page), soft };
};

describe("tone inks", () => {
  it.each(Array.flatMap(SCHEMES, (scheme) => Array.map(ROLES, (role) => [scheme, role] as const)))(
    "%s %s ink reads at 4.5:1 on the page, tile and soft surfaces",
    (scheme, role) => {
      const ink = rgbOf(THEME[scheme][TONE_ROLES[role].ink]);
      const { page, tile, soft } = surfacesOf(scheme, role);

      expect(contrast(ink, page)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(ink, tile)).toBeGreaterThanOrEqual(TEXT_MIN);
      expect(contrast(ink, soft)).toBeGreaterThanOrEqual(TEXT_MIN);
    },
  );
});
