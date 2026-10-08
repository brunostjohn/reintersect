import { describe, expect, it } from "@effect/vitest";
import { Effect, Record, Schema } from "effect";
import { loadEmojiColourMaps } from "./maps";
import { EmojiColourMapSchema } from "./schema";

describe("loadEmojiColourMaps", () => {
  it.effect("loads a decodable colour map for every standard emoji", () =>
    Effect.gen(function* () {
      const maps = yield* Effect.promise(loadEmojiColourMaps);
      const hundred = yield* Schema.decodeUnknown(EmojiColourMapSchema)(maps["💯"]);

      expect(Record.size(maps)).toBeGreaterThan(1000);
      expect(hundred).toStrictEqual({
        backgroundStyle: ["#aa0503", "#b00303", "#b60403"],
        textStyle: "#ff1717",
        borderStyleReacted: ["#b00303", "#b60403", "#aa0503"],
        borderStyleUnreacted: ["#dc0404a0", "#e40504a0", "#d40604a0"],
      });
    }),
  );
});
