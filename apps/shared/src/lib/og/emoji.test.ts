import { inflateSync } from "node:zlib";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Encoding } from "effect";
import { vi } from "vitest";
import { makeOgAssetLoader } from "./emoji";

vi.mock("$lib/server/ogEmoji", async () => {
  const { Effect: ServerEffect } = await import("effect");
  const { openAppleEmojiFont } = await import("./appleEmoji");
  const { appleEmojiTestFont } = await import("$lib/server/fonts/appleEmojiFontFixture");
  const font = openAppleEmojiFont(
    appleEmojiTestFont({ names: ["u1F680", "u1F469_u1F4BB.3"], ppems: [32, 64] }),
  );

  return { loadOgEmojiFont: ServerEffect.succeed(font) };
});

const PNG_DATA_URI_PREFIX = "data:image/png;base64,";

const ROCKET_PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1, 64);

const TECHNOLOGIST_PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 2, 64);

describe("makeOgAssetLoader", () => {
  it.effect("draws emoji with the Apple Color Emoji glyph as a PNG data URI", () =>
    Effect.gen(function* () {
      const load = yield* makeOgAssetLoader;

      expect(yield* Effect.promise(() => load("emoji", "🚀"))).toBe(
        `${PNG_DATA_URI_PREFIX}${Encoding.encodeBase64(ROCKET_PNG)}`,
      );
      expect(yield* Effect.promise(() => load("emoji", "👩🏽‍💻"))).toBe(
        `${PNG_DATA_URI_PREFIX}${Encoding.encodeBase64(TECHNOLOGIST_PNG)}`,
      );
    }),
  );

  it.effect.each(["😀", "👨‍👩‍👧‍👦"])(
    "hides %s behind a transparent pixel when the font has no single glyph for it",
    (emoji) =>
      Effect.gen(function* () {
        const load = yield* makeOgAssetLoader;
        const dataUri = yield* Effect.promise(() => load("emoji", emoji));
        const png = Either.getOrThrow(
          Encoding.decodeBase64(String(dataUri).slice(PNG_DATA_URI_PREFIX.length)),
        );
        const header = new DataView(png.buffer);
        const pixelsStart = 41;

        expect(dataUri).toEqual(expect.stringMatching(/^data:image\/png;base64,/u));
        expect([header.getUint32(16), header.getUint32(20), png[25]]).toEqual([1, 1, 6]);
        expect([
          ...inflateSync(png.subarray(pixelsStart, pixelsStart + header.getUint32(33))),
        ]).toEqual([0, 0, 0, 0, 0]);
      }),
  );

  it.effect("loads no fonts for other scripts", () =>
    Effect.gen(function* () {
      const load = yield* makeOgAssetLoader;

      expect(yield* Effect.promise(() => load("ja-JP", "会議"))).toEqual([]);
    }),
  );
});
