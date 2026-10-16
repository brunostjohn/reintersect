import { describe, expect, it } from "@effect/vitest";
import { toolArgumentsDigest } from "./digest";

describe("toolArgumentsDigest", () => {
  it("ignores key order and undefined fields", () => {
    expect(toolArgumentsDigest({ b: 1, a: { d: [1, 2], c: "x" }, skipped: undefined })).toBe(
      toolArgumentsDigest({ a: { c: "x", d: [1, 2] }, b: 1 }),
    );
  });

  it("changes when a value changes", () => {
    expect(toolArgumentsDigest({ a: [1, 2] })).not.toBe(toolArgumentsDigest({ a: [2, 1] }));
    expect(toolArgumentsDigest({ a: "1" })).not.toBe(toolArgumentsDigest({ a: 1 }));
  });

  it("digests missing input as null", () => {
    expect(toolArgumentsDigest(undefined)).toBe(toolArgumentsDigest(null));
    expect(toolArgumentsDigest(undefined)).toMatch(/^[0-9a-f]{64}$/);
  });
});
