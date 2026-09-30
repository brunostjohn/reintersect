import { describe, expect, it } from "@effect/vitest";
import { formatCallTimestamp, groupTranscriptSegments, renderTranscriptLine } from "./group";

const segment = (seq: number, participantId: string, startMs: number, endMs: number) => ({
  seq,
  participantId,
  startMs,
  endMs,
  text: `line ${seq}`,
});

describe("groupTranscriptSegments", () => {
  it("merges consecutive same-speaker segments below the gap threshold", () => {
    const turns = groupTranscriptSegments([
      segment(0, "a", 0, 1000),
      segment(1, "a", 2000, 3000),
      segment(2, "a", 6000, 7000),
      segment(3, "b", 7500, 8000),
      segment(4, "a", 8200, 9000),
    ]);

    expect(
      turns.map((turn) => [
        turn.participantId,
        turn.startMs,
        turn.endMs,
        turn.segments.map((item) => item.seq),
      ]),
    ).toEqual([
      ["a", 0, 3000, [0, 1]],
      ["a", 6000, 7000, [2]],
      ["b", 7500, 8000, [3]],
      ["a", 8200, 9000, [4]],
    ]);
  });

  it("honours a custom gap", () => {
    const turns = groupTranscriptSegments([segment(0, "a", 0, 1000), segment(1, "a", 6000, 7000)], {
      gapMs: 10_000,
    });

    expect(turns).toHaveLength(1);
  });

  it("returns no turns for no segments", () => {
    expect(groupTranscriptSegments([])).toEqual([]);
  });
});

describe("formatCallTimestamp", () => {
  it("formats minutes below an hour and hours above", () => {
    expect(formatCallTimestamp(5000)).toBe("0:05");
    expect(formatCallTimestamp(724_000)).toBe("12:04");
    expect(formatCallTimestamp(3_723_000)).toBe("1:02:03");
  });

  it("renders the model transcript line", () => {
    expect(renderTranscriptLine({ name: "Mara", startMs: 65_000, seq: 7, text: "Ship it." })).toBe(
      "Mara (1:05) [s7]: Ship it.",
    );
  });
});
