import type { EmojiColourMapPayload } from "@reintersect/database/browser";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { expectTypeOf } from "vitest";
import { type EmojiColourMap, EmojiColourMapSchema } from "./schema";

describe("EmojiColourMapSchema", () => {
  it("has the same shape as the stored colour map payload", () => {
    expectTypeOf<EmojiColourMap>().toEqualTypeOf<EmojiColourMapPayload>();
  });

  it("decodes a stored colour map", () => {
    const map = {
      backgroundStyle: ["#0e2a45", "#b41d2a"],
      textStyle: "#fef0f2",
      borderStyleReacted: ["#b41d2a", "#0e2a45"],
      borderStyleUnreacted: ["#e22434a0", "#123456a0"],
    };

    expect(Schema.decodeUnknownSync(EmojiColourMapSchema)(map)).toStrictEqual(map);
  });

  it("rejects a map without a text style", () => {
    expect(() =>
      Schema.decodeUnknownSync(EmojiColourMapSchema)({
        backgroundStyle: [],
        borderStyleReacted: [],
        borderStyleUnreacted: [],
      }),
    ).toThrow();
  });
});
