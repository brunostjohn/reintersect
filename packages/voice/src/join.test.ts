import type { ActivityTimeline, TranscriptWord } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { appendActivity, dominantSpeaker, majoritySpeaker, splitBySpeaker } from "./join.ts";

const FIRST = 1;
const SECOND = 2;
const BOTH = 3;

const timeline = (masks: ReadonlyArray<number>, startMs = 0): ActivityTimeline => ({
  startMs,
  frameMs: 100,
  masks,
});

const word = (text: string, [startMs, endMs]: readonly [number, number]): TranscriptWord => ({
  startMs,
  endMs,
  text,
  confidence: 0.9,
});

const over = (masks: ReadonlyArray<number>, [startMs, endMs]: readonly [number, number]) =>
  dominantSpeaker({ timeline: timeline(masks), startMs, endMs });

describe("appendActivity", () => {
  it("returns the chunk when the timeline is empty", () => {
    const chunk = timeline([FIRST], 500);

    expect(appendActivity(timeline([]), chunk)).toEqual(chunk);
  });

  it("appends a contiguous chunk", () => {
    expect(appendActivity(timeline([FIRST, FIRST]), timeline([SECOND, SECOND], 200)).masks).toEqual(
      [FIRST, FIRST, SECOND, SECOND],
    );
  });

  it("pads a gap with silent frames", () => {
    expect(appendActivity(timeline([FIRST, FIRST]), timeline([SECOND], 400)).masks).toEqual([
      FIRST,
      FIRST,
      0,
      0,
      SECOND,
    ]);
  });

  it("replaces the frames an overlapping chunk covers and keeps the rest", () => {
    expect(
      appendActivity(timeline([FIRST, FIRST, FIRST, FIRST]), timeline([SECOND], 100)).masks,
    ).toEqual([FIRST, SECOND, FIRST, FIRST]);
  });

  it("drops chunk frames from before the timeline starts", () => {
    expect(appendActivity(timeline([FIRST, FIRST], 200), timeline([SECOND, SECOND], 100))).toEqual(
      timeline([SECOND, FIRST], 200),
    );
  });

  it("treats a frame size mismatch as a defect", () => {
    expect(() =>
      appendActivity(timeline([FIRST]), { startMs: 100, frameMs: 50, masks: [SECOND] }),
    ).toThrow("frames must match");
  });
});

describe("dominantSpeaker", () => {
  it("picks the speaker with the most active frames", () => {
    expect(over([FIRST, FIRST, SECOND], [0, 300])).toBe(0);
  });

  it("counts overlap frames for every active speaker", () => {
    expect(over([BOTH, SECOND, 0], [0, 300])).toBe(1);
  });

  it("breaks ties toward the lower speaker index", () => {
    expect(over([FIRST, SECOND], [0, 200])).toBe(0);
  });

  it("reads higher speaker bits", () => {
    expect(over([4, 4, 5], [0, 300])).toBe(2);
  });

  it("treats a frame ending at the word start as outside the word", () => {
    expect(over([FIRST, SECOND, FIRST], [100, 200])).toBe(1);
  });

  it("uses the containing frame for a zero length word", () => {
    expect(over([FIRST, SECOND, FIRST], [150, 150])).toBe(1);
  });

  it("returns null without active frames or outside the timeline", () => {
    expect(over([0, 0], [0, 200])).toBeNull();
    expect(over([FIRST], [5000, 6000])).toBeNull();
  });
});

describe("splitBySpeaker", () => {
  it("splits words into runs at speaker changes", () => {
    const words = [
      word("Hello", [0, 200]),
      word("there.", [200, 400]),
      word("Hi", [400, 600]),
      word("back.", [600, 800]),
    ];

    const runs = splitBySpeaker({
      words,
      timeline: timeline([FIRST, FIRST, FIRST, FIRST, SECOND, SECOND, SECOND, SECOND]),
    });

    expect(runs).toEqual([
      { speaker: 0, startMs: 0, endMs: 400, words: words.slice(0, 2), text: "Hello there." },
      { speaker: 1, startMs: 400, endMs: 800, words: words.slice(2), text: "Hi back." },
    ]);
  });

  it("gives a silent word the previous speaker when the gap is under 600 ms", () => {
    const runs = splitBySpeaker({
      words: [word("one", [0, 100]), word("two", [200, 300]), word("three", [400, 500])],
      timeline: timeline([FIRST, 0, 0, 0, 0, 0]),
    });

    expect(runs.map(({ speaker, text }) => [speaker, text])).toEqual([[0, "one two three"]]);
  });

  it("leaves a silent word unattributed after a gap of 600 ms or more", () => {
    const runs = splitBySpeaker({
      words: [word("one", [0, 200]), word("two", [800, 1000])],
      timeline: timeline([FIRST, FIRST]),
    });

    expect(runs.map(({ speaker, text }) => [speaker, text])).toEqual([
      [0, "one"],
      [null, "two"],
    ]);
  });

  it("attributes an overlapped word to the speaker with the most frames", () => {
    const runs = splitBySpeaker({
      words: [word("yes", [0, 200])],
      timeline: timeline([BOTH, SECOND]),
    });

    expect(runs.map(({ speaker }) => speaker)).toEqual([1]);
  });

  it("uses the latest word end for the run end", () => {
    const runs = splitBySpeaker({
      words: [word("long", [0, 400]), word("short", [100, 200])],
      timeline: timeline([FIRST, FIRST, FIRST, FIRST]),
    });

    expect(runs[0]?.endMs).toBe(400);
  });

  it("returns no runs for no words", () => {
    expect(splitBySpeaker({ words: [], timeline: timeline([FIRST]) })).toEqual([]);
  });
});

describe("majoritySpeaker", () => {
  it("picks the speaker with the most overlapping ms", () => {
    expect(
      majoritySpeaker({
        startMs: 500,
        endMs: 2000,
        spans: [
          { startMs: 0, endMs: 1000, speaker: 0 },
          { startMs: 1000, endMs: 3000, speaker: 1 },
        ],
      }),
    ).toBe(1);
  });

  it("sums several spans of one speaker", () => {
    expect(
      majoritySpeaker({
        startMs: 0,
        endMs: 1300,
        spans: [
          { startMs: 0, endMs: 400, speaker: 0 },
          { startMs: 400, endMs: 900, speaker: 1 },
          { startMs: 900, endMs: 1300, speaker: 0 },
        ],
      }),
    ).toBe(0);
  });

  it("breaks ties toward the lower speaker index", () => {
    expect(
      majoritySpeaker({
        startMs: 0,
        endMs: 200,
        spans: [
          { startMs: 100, endMs: 200, speaker: 3 },
          { startMs: 0, endMs: 100, speaker: 2 },
        ],
      }),
    ).toBe(2);
  });

  it("returns null when no span overlaps", () => {
    expect(
      majoritySpeaker({
        startMs: 0,
        endMs: 100,
        spans: [{ startMs: 100, endMs: 500, speaker: 0 }],
      }),
    ).toBeNull();
  });
});
