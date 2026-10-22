import type { Font } from "satori";
import geistLatinRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?url";
import geistLatinMedium from "@fontsource/geist/files/geist-latin-500-normal.woff?url";
import geistLatinSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?url";
import geistLatinExtRegular from "@fontsource/geist/files/geist-latin-ext-400-normal.woff?url";
import geistLatinExtMedium from "@fontsource/geist/files/geist-latin-ext-500-normal.woff?url";
import geistLatinExtSemibold from "@fontsource/geist/files/geist-latin-ext-600-normal.woff?url";
import { Effect } from "effect";
import { read } from "$app/server";
import { ogTextMeasure } from "$lib/og/ogTextMeasure";

const OG_FONT_FAMILY = "Geist";

const OG_FONT_FILES = [
  { url: geistLatinRegular, weight: 400 },
  { url: geistLatinMedium, weight: 500 },
  { url: geistLatinSemibold, weight: 600 },
  { url: geistLatinExtRegular, weight: 400 },
  { url: geistLatinExtMedium, weight: 500 },
  { url: geistLatinExtSemibold, weight: 600 },
] as const;

const readFont = ({ url, weight }: (typeof OG_FONT_FILES)[number]) =>
  Effect.promise(() => read(url).arrayBuffer()).pipe(
    Effect.map((data) => ({ name: OG_FONT_FAMILY, data, weight, style: "normal" }) satisfies Font),
  );

export const loadOgFonts = Effect.runSync(
  Effect.cached(Effect.forEach(OG_FONT_FILES, readFont, { concurrency: "unbounded" })),
);

export const loadOgTextMeasure = Effect.runSync(
  Effect.cached(Effect.map(loadOgFonts, ogTextMeasure)),
);
