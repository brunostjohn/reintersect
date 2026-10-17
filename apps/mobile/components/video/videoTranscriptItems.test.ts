/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { activeCueSeq, videoTranscriptItems } from "./videoTranscriptItems";

const cue = (seq: number, startMs: number) => ({ seq, startMs, endMs: startMs + 1000, text: "" });
const cues = [cue(1, 0), cue(2, 2000), cue(3, 4000)];

describe("videoTranscriptItems", () => {
  it("lists every cue under the header when the transcript is ready and open", () => {
    expect(
      videoTranscriptItems({ state: "ready", cues, open: true }).map((item) => item.key),
    ).toEqual(["header", "cue:1", "cue:2", "cue:3"]);
  });

  it("shows the state line instead of cues while the transcript is not ready", () => {
    expect(videoTranscriptItems({ state: "preparing", cues: [], open: true })).toEqual([
      { kind: "header", key: "header" },
      { kind: "state", key: "state", state: "preparing" },
    ]);
  });

  it("keeps only the header while collapsed", () => {
    expect(videoTranscriptItems({ state: "ready", cues, open: false })).toEqual([
      { kind: "header", key: "header" },
    ]);
  });
});

describe("activeCueSeq", () => {
  it("picks the last cue that has started", () => {
    expect(activeCueSeq(cues, 2500)).toBe(2);
    expect(activeCueSeq(cues, 4000)).toBe(3);
  });

  it("returns null before the first cue", () => {
    expect(activeCueSeq([cue(1, 1000)], 500)).toBeNull();
  });
});
