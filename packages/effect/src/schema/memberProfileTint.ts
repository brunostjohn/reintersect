import { Array, Number, Option, Order, pipe } from "effect";

type Rgb = readonly [number, number, number];

interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

interface TintTheme {
  readonly lightness: ReadonlyArray<number>;
  readonly chromaMax: number;
  readonly surface: string;
  readonly foreground: Rgb;
  readonly muted: Rgb;
}

export interface ProfileTints {
  readonly light: string;
  readonly dark: string;
}

export const PROFILE_TINT_FOREGROUND_CONTRAST = 7;
export const PROFILE_TINT_MUTED_CONTRAST = 4.5;
export const NEUTRAL_BANNER_ACCENT = "#71717a";

export const PROFILE_TINT_TEXT = {
  light: { foreground: "#09090b", muted: "#71717a", surface: "#fafafa" },
  dark: { foreground: "#fafafa", muted: "#a1a1aa", surface: "#18181b" },
} as const;

const ACCENT_PATTERN = /^#[\da-f]{6}$/iu;
const OPAQUE_ALPHA = 128;
const BUCKET_SIZE = 16;
const SATURATION_WEIGHT = 3;
const GAMUT_STEPS = 24;

export const hexToRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const channelHex = (channel: number) =>
  Math.round(Number.clamp(channel, { minimum: 0, maximum: 255 }))
    .toString(16)
    .padStart(2, "0");

export const rgbToHex = ([r, g, b]: Rgb) => `#${channelHex(r)}${channelHex(g)}${channelHex(b)}`;

const toLinear = (channel: number) => {
  const value = channel / 255;

  return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const fromLinear = (value: number) =>
  255 * (value <= 0.003_130_8 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);

const relativeLuminance = ([r, g, b]: Rgb) =>
  0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

export const contrastRatio = (first: Rgb, second: Rgb) => {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));

  return (lighter + 0.05) / (darker + 0.05);
};

const rgbToOklch = (rgb: Rgb): Oklch => {
  const [r, g, b] = Array.map(rgb, toLinear);
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  const labA = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
  const labB = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;

  return {
    l: 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
    c: Math.hypot(labA, labB),
    h: Math.atan2(labB, labA),
  };
};

const oklchToLinear = ({ l, c, h }: Oklch): Rgb => {
  const labA = c * Math.cos(h);
  const labB = c * Math.sin(h);
  const long = (l + 0.396_337_777_4 * labA + 0.215_803_757_3 * labB) ** 3;
  const medium = (l - 0.105_561_345_8 * labA - 0.063_854_172_8 * labB) ** 3;
  const short = (l - 0.089_484_177_5 * labA - 1.291_485_548 * labB) ** 3;

  return [
    4.076_741_662_1 * long - 3.307_711_591_3 * medium + 0.230_969_929_2 * short,
    -1.268_438_004_6 * long + 2.609_757_401_1 * medium - 0.341_319_396_5 * short,
    -0.004_196_086_3 * long - 0.703_418_614_7 * medium + 1.707_614_701 * short,
  ];
};

const inGamut = (linear: Rgb) => Array.every(linear, (value) => value >= 0 && value <= 1);

const oklchToRgb = (color: Oklch) =>
  pipe(
    Array.range(0, GAMUT_STEPS),
    Array.map((step) => oklchToLinear({ ...color, c: color.c * (1 - step / GAMUT_STEPS) })),
    Array.findFirst(inGamut),
    Option.getOrElse(() => oklchToLinear({ ...color, c: 0 })),
    ([r, g, b]): Rgb => [fromLinear(r), fromLinear(g), fromLinear(b)],
  );

const TINT_THEMES = {
  light: {
    lightness: [0.972, 0.976, 0.98, 0.985],
    chromaMax: 0.03,
    surface: PROFILE_TINT_TEXT.light.surface,
    foreground: hexToRgb(PROFILE_TINT_TEXT.light.foreground),
    muted: hexToRgb(PROFILE_TINT_TEXT.light.muted),
  },
  dark: {
    lightness: [0.31, 0.28, 0.25, 0.22],
    chromaMax: 0.055,
    surface: PROFILE_TINT_TEXT.dark.surface,
    foreground: hexToRgb(PROFILE_TINT_TEXT.dark.foreground),
    muted: hexToRgb(PROFILE_TINT_TEXT.dark.muted),
  },
} satisfies { readonly [Theme in keyof ProfileTints]: TintTheme };

const readable = (theme: TintTheme) => (tint: Rgb) =>
  contrastRatio(tint, theme.foreground) >= PROFILE_TINT_FOREGROUND_CONTRAST &&
  contrastRatio(tint, theme.muted) >= PROFILE_TINT_MUTED_CONTRAST;

interface TintOptions {
  readonly accent: Oklch;
  readonly theme: TintTheme;
}

const tintFor = ({ accent, theme }: TintOptions) =>
  pipe(
    theme.lightness,
    Array.map((l) =>
      rgbToHex(oklchToRgb({ l, c: Math.min(accent.c, theme.chromaMax), h: accent.h })),
    ),
    Array.findFirst((hex) => readable(theme)(hexToRgb(hex))),
    Option.getOrElse(() => theme.surface),
  );

export const isBannerAccent = (value: string) => ACCENT_PATTERN.test(value);

export const profileBannerTints = (accent: string): ProfileTints => {
  const color = rgbToOklch(hexToRgb(isBannerAccent(accent) ? accent : NEUTRAL_BANNER_ACCENT));

  return {
    light: tintFor({ accent: color, theme: TINT_THEMES.light }),
    dark: tintFor({ accent: color, theme: TINT_THEMES.dark }),
  };
};

const saturationOf = ([r, g, b]: Rgb) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

const bucketKey = ([r, g, b]: Rgb) =>
  Array.map([r, g, b], (channel) => Math.floor(channel / BUCKET_SIZE)).join(".");

const averageRgb = (pixels: Array.NonEmptyReadonlyArray<Rgb>): Rgb => [
  Number.sumAll(Array.map(pixels, ([r]) => r)) / pixels.length,
  Number.sumAll(Array.map(pixels, ([, g]) => g)) / pixels.length,
  Number.sumAll(Array.map(pixels, ([, , b]) => b)) / pixels.length,
];

const bucketWeight = (pixels: Array.NonEmptyReadonlyArray<Rgb>) =>
  pixels.length * (1 + SATURATION_WEIGHT * saturationOf(averageRgb(pixels)));

const opaquePixels = (rgba: Iterable<number>) =>
  pipe(
    Array.chunksOf(Array.fromIterable(rgba), 4),
    Array.filterMap(([r, g = 0, b = 0, alpha = 0]) =>
      alpha >= OPAQUE_ALPHA ? Option.some<Rgb>([r, g, b]) : Option.none(),
    ),
  );

export const bannerAccentFromPixels = (rgba: Iterable<number>) =>
  pipe(
    Object.values(Array.groupBy(opaquePixels(rgba), bucketKey)),
    Array.match({
      onEmpty: () => NEUTRAL_BANNER_ACCENT,
      onNonEmpty: (buckets) =>
        rgbToHex(averageRgb(Array.max(buckets, Order.mapInput(Order.number, bucketWeight)))),
    }),
  );
