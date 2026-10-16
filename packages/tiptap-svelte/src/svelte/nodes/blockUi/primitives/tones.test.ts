import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Array, Option, pipe, Record } from "effect";
import { describe, expect, it } from "vitest";
import { TONE_CLASSES } from "./tones.ts";

type Rgb = readonly [number, number, number];

interface ThemeTokens {
  readonly [name: string]: string;
}

interface Surfaces {
  readonly [surface: string]: Rgb;
}

const TONES = ["neutral", "info", "success", "warning", "danger"] as const;

const FILL_TOKEN = {
  neutral: "muted-foreground",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "destructive",
} as const;

const CHART_SLOTS = [1, 2, 3, 4, 5] as const;

const TEXT_MIN = 4.5;

const GRAPHIC_MIN = 3;

const stylesheet = readFileSync(
  join(process.cwd(), "node_modules/@reintersect/tailwind-config/styles.css"),
  "utf8",
);

const dashboardStylesheet = readFileSync(
  join(process.cwd(), "../../apps/dashboard/src/app.css"),
  "utf8",
);

const tokensIn = (block: string): ThemeTokens =>
  Record.fromEntries(
    Array.map(Array.fromIterable(block.matchAll(/--([\w-]+):\s*([^;]+);/gu)), ([, name, value]) => [
      name ?? "",
      (value ?? "").trim(),
    ]),
  );

const blockOf = (css: string, selector: RegExp) =>
  pipe(
    Option.fromNullable(css.match(selector)?.[1]),
    Option.getOrThrowWith(() => new Error(`Missing ${selector.source}`)),
  );

const LIGHT = tokensIn(blockOf(stylesheet, /:root\s*\{([^}]*)\}/u));

const DARK = tokensIn(blockOf(stylesheet, /\.dark\s*\{([^}]*)\}/u));

const DASHBOARD_LIGHT = tokensIn(
  blockOf(dashboardStylesheet, /:root:not\(\.dark\)\s*\{([^}]*)\}/u),
);

const hsl = (value: string): Rgb => {
  const [h = 0, s = 0, l = 0] = Array.map(value.split(/\s+/u), (part) => Number.parseFloat(part));
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;

    return 255 * (lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };

  return [channel(0), channel(8), channel(4)];
};

const over = (top: Rgb, alpha: number, bottom: Rgb): Rgb => [
  top[0] * alpha + bottom[0] * (1 - alpha),
  top[1] * alpha + bottom[1] * (1 - alpha),
  top[2] * alpha + bottom[2] * (1 - alpha),
];

const linear = (channel: number) => {
  const c = channel / 255;

  return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const ratioOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const contrast = (a: Rgb, b: Rgb) => ratioOf(luminance(a), luminance(b));

const oklchLuminance = (value: string) => {
  const lightness = Number.parseFloat(value.replace(/^oklch\(/u, ""));

  return lightness ** 3;
};

const token = (tokens: ThemeTokens, name: string) =>
  pipe(
    Option.fromNullable(tokens[name]),
    Option.getOrThrowWith(() => new Error(`Missing --${name}`)),
  );

interface ThemeCase {
  readonly name: string;
  readonly tokens: ThemeTokens;
  readonly threadMuted: ReadonlyArray<string>;
}

const THEMES: ReadonlyArray<ThemeCase> = [
  {
    name: "light",
    tokens: LIGHT,
    threadMuted: [token(LIGHT, "muted"), token(DASHBOARD_LIGHT, "muted")],
  },
  { name: "dark", tokens: DARK, threadMuted: [token(DARK, "muted")] },
];

const surfacesOf = ({ tokens, threadMuted }: ThemeCase) => {
  const page = hsl(token(tokens, "background"));
  const foreground = hsl(token(tokens, "foreground"));
  const threads = Array.map(threadMuted, (muted) => over(hsl(muted), 0.5, page));
  const grounds: Surfaces = Record.fromEntries([
    ["page", page] as const,
    ...Array.map(threads, (thread, index) => [`thread ${index}`, thread] as const),
  ]);
  const tiles: Surfaces = Record.fromEntries(
    Array.map(
      threads,
      (thread, index) => [`tile on thread ${index}`, over(foreground, 0.04, thread)] as const,
    ),
  );

  return { grounds, everywhere: { ...grounds, ...tiles } };
};

const softOf = (theme: ThemeCase, tone: (typeof TONES)[number], surface: Rgb) =>
  tone === "neutral"
    ? over(hsl(token(theme.tokens, "foreground")), 0.06, surface)
    : over(hsl(token(theme.tokens, FILL_TOKEN[tone])), 0.1, surface);

describe("tone tokens", () => {
  it.each(THEMES)(
    "keeps every ink at 4.5:1 on the page, thread, tile and their washes in $name",
    (theme) => {
      const { everywhere } = surfacesOf(theme);

      for (const tone of TONES) {
        const ink = hsl(token(theme.tokens, `tone-${tone}-ink`));

        for (const [surface, color] of Record.toEntries(everywhere)) {
          expect(contrast(ink, color), `${tone} ink on ${surface}`).toBeGreaterThanOrEqual(
            TEXT_MIN,
          );
          expect(
            contrast(ink, softOf(theme, tone, color)),
            `${tone} ink on its wash over ${surface}`,
          ).toBeGreaterThanOrEqual(TEXT_MIN);
        }
      }
    },
  );

  it.each(THEMES)("keeps secondary text readable on every tone's wash in $name", (theme) => {
    const neutral = hsl(token(theme.tokens, "tone-neutral-ink"));

    for (const [surface, color] of Record.toEntries(surfacesOf(theme).everywhere)) {
      for (const tone of TONES) {
        expect(
          contrast(neutral, softOf(theme, tone, color)),
          `neutral ink on the ${tone} wash over ${surface}`,
        ).toBeGreaterThanOrEqual(TEXT_MIN);
      }
    }
  });

  it.each(THEMES)("keeps neutral chip text readable in $name", (theme) => {
    const foreground = hsl(token(theme.tokens, "foreground"));

    for (const [surface, color] of Record.toEntries(surfacesOf(theme).everywhere)) {
      const wash = softOf(theme, "neutral", color);

      expect(
        contrast(over(foreground, 0.8, wash), wash),
        `chip text on ${surface}`,
      ).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  });

  it.each(THEMES)("keeps tone fills and chart slots at 3:1 in $name", (theme) => {
    const { grounds } = surfacesOf(theme);

    for (const [surface, color] of Record.toEntries(grounds)) {
      for (const tone of TONES) {
        const fill = hsl(token(theme.tokens, FILL_TOKEN[tone]));

        expect(contrast(fill, color), `${tone} fill on ${surface}`).toBeGreaterThanOrEqual(
          GRAPHIC_MIN,
        );
      }

      for (const slot of CHART_SLOTS) {
        const chart = oklchLuminance(token(theme.tokens, `block-chart-${slot}`));

        expect(
          ratioOf(chart, luminance(color)),
          `chart ${slot} on ${surface}`,
        ).toBeGreaterThanOrEqual(GRAPHIC_MIN);
      }
    }
  });

  it("maps every tone to its ink utility", () => {
    for (const tone of TONES) {
      expect(TONE_CLASSES[tone].ink).toBe(`text-tone-${tone}`);
    }
  });
});
