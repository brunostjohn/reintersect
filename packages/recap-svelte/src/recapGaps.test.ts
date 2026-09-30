import type { RecapTranscriptSegment } from "./types";
import { describe, expect, it } from "vitest";
import { recapGapsAround } from "./recapGaps";

const line = (seq: number, startMs: number): RecapTranscriptSegment => ({
  id: `segment-${seq}`,
  seq,
  participantId: "ada",
  startMs,
  endMs: startMs + 2000,
  text: "Line",
});

const EARLY = { startMs: 1000, endMs: 5000 };
const MIDDLE = { startMs: 30_000, endMs: 90_000 };
const LATE = { startMs: 200_000, endMs: null };
const GAPS = [EARLY, MIDDLE, LATE];

describe("recapGapsAround", () => {
  it("puts each gap before the first line spoken after it started", () => {
    expect(
      recapGapsAround({ gaps: GAPS, segment: line(0, 6000), previous: undefined, next: null }),
    ).toStrictEqual({ before: [EARLY], after: [] });
    expect(
      recapGapsAround({
        gaps: GAPS,
        segment: line(1, 95_000),
        previous: line(0, 6000),
        next: null,
      }),
    ).toStrictEqual({ before: [MIDDLE], after: [] });
  });

  it("puts gaps after the last line and none next to a line whose neighbours aren't loaded", () => {
    expect(
      recapGapsAround({ gaps: GAPS, segment: line(2, 100_000), previous: null, next: undefined }),
    ).toStrictEqual({ before: [], after: [LATE] });
  });
});
