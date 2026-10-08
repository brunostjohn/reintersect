import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { ThemeScheme } from "@/lib/theme";
import { Array, Option } from "effect";

interface Rgba {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

type Channel = "red" | "green" | "blue";

interface MixOptions {
  readonly first: Rgba;
  readonly second: Rgba;
  readonly weight: number;
}

export interface ReactionChipColourOptions {
  readonly colourMap: EmojiColourMap | undefined;
  readonly isReacted: boolean;
  readonly scheme: ThemeScheme;
}

const HEX_PATTERN = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i;

const HEX_RADIX = 16;

const MAX_CHANNEL = 255;

const ALPHA_PRECISION = 3;

const WHITE: Rgba = { alpha: 1, blue: 255, green: 255, red: 255 };

const HALF_WHITE: Rgba = { ...WHITE, alpha: 0.5 };

const HALF_FOREGROUND: Rgba = { alpha: 0.5, blue: 11, green: 9, red: 9 };

const TINT_OPACITY = {
  dark: { reacted: 0.3, rest: 0.175 },
  light: { reacted: 0.25, rest: 0.2 },
} as const;

const REACTED_EDGE = {
  dark: { base: HALF_WHITE, fallback: HALF_WHITE, weight: 0.7 },
  light: { base: WHITE, fallback: HALF_FOREGROUND, weight: 0.75 },
} as const;

const parseHex = (hex: string) =>
  Option.map(Option.fromNullable(HEX_PATTERN.exec(hex)), ([, red, green, blue, alpha]) => ({
    alpha: alpha === undefined ? 1 : Number.parseInt(alpha, HEX_RADIX) / MAX_CHANNEL,
    blue: Number.parseInt(blue, HEX_RADIX),
    green: Number.parseInt(green, HEX_RADIX),
    red: Number.parseInt(red, HEX_RADIX),
  }));

const mix = ({ first, second, weight }: MixOptions) => {
  const alpha = first.alpha * weight + second.alpha * (1 - weight);
  const channel = (key: Channel) =>
    Math.round(
      (first[key] * first.alpha * weight + second[key] * second.alpha * (1 - weight)) / alpha,
    );

  return `rgba(${channel("red")}, ${channel("green")}, ${channel("blue")}, ${Number(alpha.toFixed(ALPHA_PRECISION))})`;
};

const gradientStops = ([first, second, ...rest]: ReadonlyArray<string>) =>
  first === undefined ? null : ([first, second ?? first, ...rest] as const);

export const reactionChipColours = ({
  colourMap,
  isReacted,
  scheme,
}: ReactionChipColourOptions) => {
  const tint = TINT_OPACITY[scheme];
  const edge = REACTED_EDGE[scheme];
  const edgeColour = Option.fromNullable(colourMap).pipe(
    Option.flatMap((map) => Array.head(map.borderStyleReacted)),
    Option.flatMap(parseHex),
    Option.getOrElse(() => edge.fallback),
  );

  return {
    edgeColour: isReacted
      ? mix({ first: edgeColour, second: edge.base, weight: edge.weight })
      : null,
    gradient: gradientStops(colourMap?.backgroundStyle ?? []),
    tintOpacity: isReacted ? tint.reacted : tint.rest,
  };
};
