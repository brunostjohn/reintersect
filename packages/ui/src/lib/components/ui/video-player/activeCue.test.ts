import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { findActiveCue } from "./activeCue.ts";

const CUES = [
  { seq: 0, startMs: 1000, endMs: 3000, text: "Welcome back." },
  { seq: 1, startMs: 3000, endMs: 6000, text: "Here is the new flow." },
  { seq: 2, startMs: 12_000, endMs: 15_000, text: "And the settings page." },
];

const activeSeq = (timeMs: number) =>
  findActiveCue(CUES, timeMs).pipe(Option.map((cue) => cue.seq));

describe("findActiveCue", () => {
  it("finds nothing in an empty transcript", () => {
    expect(findActiveCue([], 2000)).toEqual(Option.none());
  });

  it("finds nothing before the first cue", () => {
    expect(activeSeq(500)).toEqual(Option.none());
  });

  it("finds the cue that contains the time", () => {
    expect(activeSeq(1000)).toEqual(Option.some(0));
    expect(activeSeq(2999)).toEqual(Option.some(0));
    expect(activeSeq(3000)).toEqual(Option.some(1));
    expect(activeSeq(13_000)).toEqual(Option.some(2));
  });

  it("keeps the previous cue through a short gap", () => {
    expect(activeSeq(7000)).toEqual(Option.some(1));
    expect(activeSeq(7500)).toEqual(Option.some(1));
  });

  it("finds nothing in a long gap", () => {
    expect(activeSeq(7501)).toEqual(Option.none());
    expect(activeSeq(11_999)).toEqual(Option.none());
  });

  it("releases the last cue once the time runs past it", () => {
    expect(activeSeq(16_000)).toEqual(Option.some(2));
    expect(activeSeq(20_000)).toEqual(Option.none());
  });
});
