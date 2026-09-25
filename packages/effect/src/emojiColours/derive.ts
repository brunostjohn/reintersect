import type { PaletteColour } from "./types";
import { Array, Order } from "effect";

const NON_HEX_PATTERN = /[^0-9a-f]/gi;

const FULL_HEX_LENGTH = 6;

const BORDER_LUMINANCE = -0.2;

const TEXT_LUMINANCE = 0.9;

const FALLBACK_TEXT_HEX = "#000000";

const LEADING_COLOUR_COUNT = 3;

const UNREACTED_ALPHA_SUFFIX = "a0";

const channelHex = (channel: number) => channel.toString(16).padStart(2, "0");

export const rgbHex = ([red, green, blue]: PaletteColour) =>
  `#${channelHex(red)}${channelHex(green)}${channelHex(blue)}`;

const expandHex = (digits: string) =>
  digits.length < FULL_HEX_LENGTH
    ? `${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`
    : digits;

const lastTwo = (value: string) => `00${value}`.slice(value.length);

export const colourLuminance = (hex: string, lum: number) => {
  const digits = expandHex(hex.replace(NON_HEX_PATTERN, ""));
  const factor = lum || 0;

  const channels = Array.makeBy(3, (index) => {
    const channel = Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);

    return lastTwo(Math.round(Math.min(Math.max(0, channel + channel * factor), 255)).toString(16));
  });

  return `#${channels.join("")}`;
};

export const emojiColourMapFromPalette = (palette: ReadonlyArray<PaletteColour>) => {
  const hexes = Array.map(palette, rgbHex);
  const leading = Array.take(hexes, LEADING_COLOUR_COUNT);
  const darkened = Array.map(leading, (hex) => colourLuminance(hex, BORDER_LUMINANCE));
  const textHex = Array.sort(hexes, Order.string)[Math.round((palette.length / 4) * 3)];

  return {
    backgroundStyle: Array.sort(darkened, Order.string),
    textStyle: colourLuminance(textHex ?? FALLBACK_TEXT_HEX, TEXT_LUMINANCE),
    borderStyleReacted: darkened,
    borderStyleUnreacted: Array.map(leading, (hex) => `${hex}${UNREACTED_ALPHA_SUFFIX}`),
  };
};
