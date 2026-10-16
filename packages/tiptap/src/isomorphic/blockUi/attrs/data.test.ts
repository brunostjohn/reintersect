import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { AppImageAttrsSchema, ImageAttrsSchema } from "./data.ts";

const decodeStored = Schema.decodeUnknownEither(ImageAttrsSchema, { onExcessProperty: "error" });

const decodeApp = Schema.decodeUnknownEither(AppImageAttrsSchema, { onExcessProperty: "error" });

const STORED = { assetId: "asset_graph", alt: "Build graph", aspect: "auto", size: "md" };

describe("image natural size", () => {
  it("lets a stored image carry the natural size the backend read from its bytes", () => {
    expect(Either.isRight(decodeStored({ ...STORED, width: 1600, height: 900 }))).toBe(true);
    expect(Either.isRight(decodeStored(STORED))).toBe(true);
  });

  it.each([
    ["zero", { width: 0, height: 900 }],
    ["fractional", { width: 1600.5, height: 900 }],
    ["negative", { width: 1600, height: -1 }],
  ])("refuses a %s dimension", (_, size) => {
    expect(Either.isLeft(decodeStored({ ...STORED, ...size }))).toBe(true);
  });

  it("never takes a size from an app, which only sends a source", () => {
    expect(
      Either.isLeft(
        decodeApp({
          src: "https://example.com/graph.png",
          alt: "Build graph",
          aspect: "auto",
          size: "md",
          width: 1600,
          height: 900,
        }),
      ),
    ).toBe(true);
  });
});
