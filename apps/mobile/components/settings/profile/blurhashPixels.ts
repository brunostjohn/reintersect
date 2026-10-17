import { Array } from "effect";

type LinearRgb = readonly [number, number, number];

const BASE83 =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";
const AC_QUANT = 19;
const AC_CENTER = 9;
const MAX_AC_SCALE = 166;
const OPAQUE = 255;
const CHANNEL_SPAN = 256;
const BLACK: LinearRgb = [0, 0, 0];

const decode83 = (value: string) =>
  Array.reduce(value.split(""), 0, (sum, character) => sum * 83 + BASE83.indexOf(character));

const toLinear = (channel: number) => {
  const value = channel / 255;

  return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const toSrgb = (linear: number) => {
  const value = Math.max(0, Math.min(1, linear));

  return Math.round(
    value <= 0.003_130_8 ? value * 12.92 * 255 : (1.055 * value ** (1 / 2.4) - 0.055) * 255,
  );
};

const signedSquare = (value: number) => Math.sign(value) * value ** 2;

const decodeDc = (value: number): LinearRgb => [
  toLinear(Math.floor(value / CHANNEL_SPAN ** 2)),
  toLinear(Math.floor(value / CHANNEL_SPAN) % CHANNEL_SPAN),
  toLinear(value % CHANNEL_SPAN),
];

const decodeAc = (value: number, maximum: number): LinearRgb => [
  signedSquare((Math.floor(value / (AC_QUANT * AC_QUANT)) - AC_CENTER) / AC_CENTER) * maximum,
  signedSquare(((Math.floor(value / AC_QUANT) % AC_QUANT) - AC_CENTER) / AC_CENTER) * maximum,
  signedSquare(((value % AC_QUANT) - AC_CENTER) / AC_CENTER) * maximum,
];

interface BlurhashPixelsOptions {
  readonly hash: string;
  readonly width: number;
  readonly height: number;
}

export const blurhashPixels = ({ hash, width, height }: BlurhashPixelsOptions) => {
  const sizeFlag = decode83(hash.charAt(0));
  const componentsX = (sizeFlag % 9) + 1;
  const componentsY = Math.floor(sizeFlag / 9) + 1;

  if (hash.length !== 4 + 2 * componentsX * componentsY) return [];

  const maximum = (decode83(hash.charAt(1)) + 1) / MAX_AC_SCALE;
  const colors = Array.makeBy(componentsX * componentsY, (index) =>
    index === 0
      ? decodeDc(decode83(hash.slice(2, 6)))
      : decodeAc(decode83(hash.slice(4 + index * 2, 6 + index * 2)), maximum),
  );

  const pixel = (x: number, y: number) =>
    Array.reduce(colors, BLACK, ([r, g, b], color, index): LinearRgb => {
      const basis =
        Math.cos((Math.PI * x * (index % componentsX)) / width) *
        Math.cos((Math.PI * y * Math.floor(index / componentsX)) / height);

      return [r + color[0] * basis, g + color[1] * basis, b + color[2] * basis];
    });

  return Array.flatMap(Array.range(0, height - 1), (y) =>
    Array.flatMap(Array.range(0, width - 1), (x) => {
      const [r, g, b] = pixel(x, y);

      return [toSrgb(r), toSrgb(g), toSrgb(b), OPAQUE];
    }),
  );
};
