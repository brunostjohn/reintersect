import type { ErrorCardId } from "./types";
import { describe, expect, it } from "@effect/vitest";
import geistRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { Effect } from "effect";
import { render } from "svelte/server";
import { MARK_DOTS } from "$lib/markDots";
import ErrorOgCard from "./ErrorOgCard.svelte";
import { ERROR_CARD_PATHS, errorCard } from "./errorCard";
import { renderOgImage } from "./renderOgImage";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const WRITTEN_DOT = 'fill="#9068f7"';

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

const cardHtml = (id: ErrorCardId) => render(ErrorOgCard, { props: { card: errorCard(id) } }).body;

describe("error cards", () => {
  it("serves each card from a fixed path under /og", () => {
    expect(ERROR_CARD_PATHS).toEqual({
      unavailable: "/og/unavailable.png",
      writing: "/og/writing.png",
      linkUnavailable: "/og/link-unavailable.png",
    });
  });

  it("says the recap isn't available without guessing why", () => {
    const card = errorCard("unavailable");
    const html = cardHtml("unavailable");

    expect(card).toMatchObject({ title: "This recap isn't available", detail: null });
    expect(html.split(WRITTEN_DOT)).toHaveLength(1);
    expect(html.match(/<circle/gu)).toHaveLength(MARK_DOTS.length);
  });

  it("says a public link isn't available without guessing why", () => {
    const html = cardHtml("linkUnavailable");

    expect(errorCard("linkUnavailable")).toMatchObject({
      title: "This link isn't available",
      detail: null,
    });
    expect(html.split(WRITTEN_DOT)).toHaveLength(1);
  });

  it("draws the recap that's still being written as a partly written mark", () => {
    const card = errorCard("writing");
    const html = cardHtml("writing");

    expect(card.title).toBe("This recap isn't ready yet");
    expect(card.detail).not.toBeNull();
    expect(html.split(WRITTEN_DOT)).toHaveLength(card.writtenDots + 1);
    expect(card.writtenDots).toBeGreaterThan(0);
    expect(card.writtenDots).toBeLessThan(MARK_DOTS.length);
  });

  it.effect.each(["unavailable", "writing", "linkUnavailable"] as const)(
    "renders the %s card to a 1200 by 630 PNG",
    (id) =>
      Effect.gen(function* () {
        const fonts = yield* loadFonts;

        const png = yield* renderOgImage({ html: cardHtml(id), width: 1200, height: 630, fonts });

        expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
        expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
      }),
  );
});
