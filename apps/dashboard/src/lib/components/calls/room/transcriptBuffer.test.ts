import type { CallTranscriptLine } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import {
  REWIND_WINDOW_MS,
  reduceTranscript,
  rewindLines,
  TRANSCRIPT_BUFFER_MAX_LINES,
  TRANSCRIPT_BUFFER_WINDOW_MS,
} from "./transcriptBuffer";

const line = (
  overrides: Partial<CallTranscriptLine> & Pick<CallTranscriptLine, "id" | "startMs">,
): CallTranscriptLine => ({
  seq: 0,
  participantIdentity: "member:m1",
  name: "Grace Hopper",
  endMs: overrides.startMs + 1000,
  text: `line ${overrides.id}`,
  final: true,
  ...overrides,
});

const fold = (segments: readonly CallTranscriptLine[]) =>
  segments.reduce<readonly CallTranscriptLine[]>(reduceTranscript, []);

describe("reduceTranscript", () => {
  it("replaces an interim with the final that reuses its id", () => {
    const interim = line({ id: "a", startMs: 0, seq: -1, final: false, text: "Let's" });
    const final = line({ id: "a", startMs: 0, seq: 3, text: "Let's ship it." });

    expect(fold([interim, final])).toEqual([final]);
  });

  it("updates an interim in place as it grows", () => {
    const first = line({ id: "a", startMs: 0, seq: -1, final: false, text: "Let's" });
    const second = { ...first, text: "Let's ship", endMs: 1500 };

    expect(fold([first, second])).toEqual([second]);
  });

  it("ignores a late interim once the final landed", () => {
    const final = line({ id: "a", startMs: 0, seq: 3, text: "Let's ship it." });
    const late = line({ id: "a", startMs: 0, seq: -1, final: false, text: "Let's" });

    expect(fold([final, late])).toEqual([final]);
  });

  it("orders by call time, then by sequence", () => {
    const lines = fold([
      line({ id: "c", startMs: 4000, seq: 3 }),
      line({ id: "b", startMs: 2000, seq: 2 }),
      line({ id: "a2", startMs: 2000, seq: 1 }),
    ]);

    expect(lines.map(({ id }) => id)).toEqual(["a2", "b", "c"]);
  });

  it("drops lines that ended too long before the newest", () => {
    const lines = fold([
      line({ id: "old", startMs: 0, endMs: 1000 }),
      line({ id: "edge", startMs: 5000, endMs: 10_000 }),
      line({ id: "new", startMs: 129_000, endMs: 10_000 + TRANSCRIPT_BUFFER_WINDOW_MS }),
    ]);

    expect(lines.map(({ id }) => id)).toEqual(["edge", "new"]);
  });

  it("keeps at most the newest lines", () => {
    const lines = fold(
      Array.from({ length: TRANSCRIPT_BUFFER_MAX_LINES + 5 }, (_, index) =>
        line({ id: `l${index}`, startMs: index * 100, seq: index }),
      ),
    );

    expect(lines).toHaveLength(TRANSCRIPT_BUFFER_MAX_LINES);
    expect(lines[0]?.id).toBe("l5");
  });
});

describe("rewindLines", () => {
  it("returns nothing for an empty buffer", () => {
    expect(rewindLines([])).toEqual([]);
  });

  it("keeps the last twenty seconds by call time and groups turns by speaker", () => {
    const priya = { participantIdentity: "guest:g1", name: "Priya" };
    const newestEnd = 60_000;
    const lines = fold([
      line({ id: "gone", startMs: 30_000, endMs: newestEnd - REWIND_WINDOW_MS }),
      line({ id: "g1", startMs: 41_000, endMs: 43_000, seq: 1 }),
      line({ id: "g2", startMs: 44_000, endMs: 46_000, seq: 2 }),
      line({ id: "p1", startMs: 47_000, endMs: 50_000, seq: 3, ...priya }),
      line({ id: "g3", startMs: 51_000, endMs: 53_000, seq: 4 }),
      line({ id: "g4", startMs: 57_000, endMs: newestEnd, seq: -1, final: false }),
    ]);

    const rewind = rewindLines(lines);

    expect(rewind.map(({ id, name }) => [id, name])).toEqual([
      ["g1", "Grace Hopper"],
      ["p1", "Priya"],
      ["g3", "Grace Hopper"],
      ["g4", "Grace Hopper"],
    ]);
    expect(rewind[0]?.segments.map(({ id }) => id)).toEqual(["g1", "g2"]);
    expect(rewind[0]).toMatchObject({ participantIdentity: "member:m1", startMs: 41_000 });
    expect(rewind[3]?.segments[0]).toMatchObject({ final: false });
  });

  it("measures the window from the newest line, never the wall clock", () => {
    const lines = fold([line({ id: "only", startMs: 1000, endMs: 2000 })]);

    expect(rewindLines(lines).map(({ id }) => id)).toEqual(["only"]);
  });
});
