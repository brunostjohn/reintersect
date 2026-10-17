/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { deterministicUlid } from "@reintersect/database/ulid";
import { Option } from "effect";
import { focusesExactly, loopStripSince } from "./loopStripState";

describe("loopStripSince", () => {
  it("reads the time out of the read watermark", () => {
    const at = Date.UTC(2026, 9, 10, 9, 30);

    expect(loopStripSince(deterministicUlid(at, "entry"))).toStrictEqual(Option.some(at));
  });

  it("has nothing to catch up on without a watermark or with a foreign id", () => {
    expect(loopStripSince(null)).toStrictEqual(Option.none());
    expect(loopStripSince(undefined)).toStrictEqual(Option.none());
    expect(loopStripSince("e0000012345.launch")).toStrictEqual(Option.none());
  });
});

describe("focusesExactly", () => {
  it("matches the same conversations in any order", () => {
    expect(focusesExactly(["b", "a"], ["a", "b"])).toBe(true);
    expect(focusesExactly(["a"], ["a", "b"])).toBe(false);
    expect(focusesExactly([], [])).toBe(false);
  });
});
