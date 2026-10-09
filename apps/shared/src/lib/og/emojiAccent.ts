// i18n-ignore-file: builds SVG markup and colour values for the OG renderer, no user-visible copy
import type { AppleEmojiFont } from "./types";
import { Resvg } from "@resvg/resvg-js";
import { Array, Encoding, Number, Option, Order, Record } from "effect";

interface Rgb {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
}

interface Hsl {
  readonly hue: number;
  readonly saturation: number;
  readonly lightness: number;
}

interface ChromaticPixel {
  readonly rgb: Rgb;
  readonly bucket: number;
  readonly weight: number;
}

const SAMPLE_SIZE = 24;

const CHANNELS = 4;

const OPAQUE_ALPHA = 250;

const MIN_SATURATION = 0.3;

const MIN_VALUE = 0.25;

const MIN_CHROMATIC_SHARE = 0.12;

const HUE_BUCKETS = 12;

const ACCENT_SATURATION = { minimum: 0.5, maximum: 0.9 };

const ACCENT_LIGHTNESS = { minimum: 0.62, maximum: 0.86, steps: 7 };

const INK: Rgb = { red: 9, green: 9, blue: 11 };

const MIN_CONTRAST = 4.5;

const channelLuminance = (channel: number) => {
  const value = channel / 255;

  return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = ({ red, green, blue }: Rgb) =>
  0.2126 * channelLuminance(red) +
  0.7152 * channelLuminance(green) +
  0.0722 * channelLuminance(blue);

const contrastWithInk = (rgb: Rgb) => (luminance(rgb) + 0.05) / (luminance(INK) + 0.05);

const hueOf = ({ red, green, blue }: Rgb) => {
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);

  if (delta === 0) return 0;
  if (max === red) return ((((green - blue) / delta) % 6) * 60 + 360) % 360;
  if (max === green) return ((blue - red) / delta + 2) * 60;

  return ((red - green) / delta + 4) * 60;
};

const chromaticPixel = ([red = 0, green = 0, blue = 0]: readonly number[]) => {
  const rgb = { red, green, blue };
  const max = Math.max(red, green, blue);
  const saturation = max === 0 ? 0 : (max - Math.min(red, green, blue)) / max;
  const value = max / 255;

  if (saturation < MIN_SATURATION || value < MIN_VALUE) return Option.none();

  return Option.some<ChromaticPixel>({
    rgb,
    bucket: Math.floor(hueOf(rgb) / (360 / HUE_BUCKETS)) % HUE_BUCKETS,
    weight: saturation * value,
  });
};

const bucketWeight = (pixels: readonly ChromaticPixel[]) =>
  Number.sumAll(Array.map(pixels, ({ weight }) => weight));

const weightedChannel = (pixels: readonly ChromaticPixel[], channel: keyof Rgb) =>
  Number.sumAll(Array.map(pixels, ({ rgb, weight }) => rgb[channel] * weight)) /
  bucketWeight(pixels);

const meanColor = (pixels: readonly ChromaticPixel[]): Rgb => ({
  red: weightedChannel(pixels, "red"),
  green: weightedChannel(pixels, "green"),
  blue: weightedChannel(pixels, "blue"),
});

const hslOf = (rgb: Rgb): Hsl => {
  const max = Math.max(rgb.red, rgb.green, rgb.blue) / 255;
  const min = Math.min(rgb.red, rgb.green, rgb.blue) / 255;
  const lightness = (max + min) / 2;
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1));

  return { hue: hueOf(rgb), saturation, lightness };
};

const rgbOf = ({ hue, saturation, lightness }: Hsl): Rgb => {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (offset: number) => {
    const sector = (offset + hue / 30) % 12;

    return 255 * (lightness - (chroma / 2) * Math.max(-1, Math.min(sector - 3, 9 - sector, 1)));
  };

  return { red: channel(0), green: channel(8), blue: channel(4) };
};

const hex = ({ red, green, blue }: Rgb) =>
  `#${Array.join(
    Array.map([red, green, blue], (channel) => Math.round(channel).toString(16).padStart(2, "0")),
    "",
  )}`;

const LIGHTNESS_STEPS = Array.makeBy(
  ACCENT_LIGHTNESS.steps,
  (index) =>
    ACCENT_LIGHTNESS.minimum +
    (index * (ACCENT_LIGHTNESS.maximum - ACCENT_LIGHTNESS.minimum)) / (ACCENT_LIGHTNESS.steps - 1),
);

const readableAccent = (rgb: Rgb) => {
  const { hue, saturation, lightness } = hslOf(rgb);
  const tone = Number.clamp(saturation, ACCENT_SATURATION);
  const shade = (step: number) => rgbOf({ hue, saturation: tone, lightness: step });

  return hex(
    Option.getOrElse(
      Array.findFirst(
        Array.map(
          Array.filter(LIGHTNESS_STEPS, (step) => step >= lightness),
          shade,
        ),
        (candidate) => contrastWithInk(candidate) >= MIN_CONTRAST,
      ),
      () => shade(ACCENT_LIGHTNESS.maximum),
    ),
  );
};

export const accentFromPixels = (pixels: Uint8Array) => {
  const opaque = Array.filter(
    Array.chunksOf(Array.fromIterable(pixels), CHANNELS),
    (pixel) => (pixel[CHANNELS - 1] ?? 0) >= OPAQUE_ALPHA,
  );
  const chromatic = Array.filterMap(opaque, chromaticPixel);

  if (chromatic.length === 0 || chromatic.length < opaque.length * MIN_CHROMATIC_SHARE) {
    return Option.none();
  }

  const buckets = Record.values(Array.groupBy(chromatic, ({ bucket }) => `${bucket}`));

  return Option.map(
    Array.head(Array.sort(buckets, Order.reverse(Order.mapInput(Order.number, bucketWeight)))),
    (heaviest) => readableAccent(meanColor(heaviest)),
  );
};

const emojiPixels = (png: Uint8Array) =>
  new Resvg(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${SAMPLE_SIZE}" height="${SAMPLE_SIZE}">`,
      `<image width="${SAMPLE_SIZE}" height="${SAMPLE_SIZE}" href="data:image/png;base64,${Encoding.encodeBase64(png)}"/>`,
      "</svg>",
    ].join(""),
  ).render().pixels;

export const emojiAccent = (font: AppleEmojiFont, emoji: string) =>
  Option.flatMap(font.image(emoji), (png) => accentFromPixels(emojiPixels(png)));
