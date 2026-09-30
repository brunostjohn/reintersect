import type { RecapCardImages } from "./types";
import { describe, expect, it } from "@effect/vitest";
import geistRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { guestRecapFixture } from "@reintersect/recap-svelte/fixtures";
import opentype from "@shuding/opentype.js";
import { Effect } from "effect";
import { render } from "svelte/server";
import RecapOgCard from "./RecapOgCard.svelte";
import { recapCard } from "./recapCard";
import { renderOgImage } from "./renderOgImage";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const NO_IMAGES: RecapCardImages = { photos: new Map(), logo: null };

const loadFonts = Effect.forEach(
  [
    { url: geistRegular, weight: 400 },
    { url: geistSemibold, weight: 600 },
  ] as const,
  ({ url, weight }) =>
    Effect.promise(() => fetch(url).then((response) => response.arrayBuffer())).pipe(
      Effect.map((data) => ({ name: "Geist", data, weight, style: "normal" as const })),
    ),
);

const pngSize = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);

  return { width: view.getUint32(16), height: view.getUint32(20) };
};

const renderCard = (title: string) =>
  Effect.gen(function* () {
    const fonts = yield* loadFonts;

    const recap = guestRecapFixture();
    const { body } = render(RecapOgCard, {
      props: { card: recapCard({ ...recap, call: { ...recap.call, title } }, NO_IMAGES) },
    });

    return yield* renderOgImage({
      html: body,
      width: 1200,
      height: 630,
      fonts,
      loadAdditionalAsset: () => Promise.resolve([]),
    });
  });

describe("renderOgImage", () => {
  it("draws glyphs at the advances satori measured, so word gaps stay even", () => {
    expect(opentype.Font.prototype.defaultRenderOptions.kerning).toBe(false);
  });

  it.effect("renders the recap card from Svelte markup to a 1200 by 630 PNG", () =>
    Effect.gen(function* () {
      const png = yield* renderCard("Importer launch plan");

      expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    }),
  );

  it.effect("clamps a very long title instead of overflowing the card", () =>
    Effect.gen(function* () {
      const png = yield* renderCard(
        "Quarterly planning for the importer, the partner brief, the support rota and every open question the team parked since the offsite in Lisbon",
      );

      expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    }),
  );
});
