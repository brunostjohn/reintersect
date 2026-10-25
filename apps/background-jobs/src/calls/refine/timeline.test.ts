import { describe, expect, it } from "@effect/vitest";
import { audioSpans, coversSegment, toCallMs, toCallSpans } from "./timeline.ts";

const SPANS = audioSpans([
  { callStartMs: 1000, samples: 16 * 10_000 },
  { callStartMs: 30_000, samples: 16 * 5000 },
]);

describe("refine timeline", () => {
  it("lays chunks end to end in the file and keeps their call times", () => {
    expect(SPANS).toEqual([
      { wavStartMs: 0, callStartMs: 1000, durationMs: 10_000 },
      { wavStartMs: 10_000, callStartMs: 30_000, durationMs: 5000 },
    ]);
  });

  it("splits an offline segment across a gap in the spool", () => {
    expect(
      toCallSpans({ segments: [{ speaker: 3, startMs: 8000, endMs: 12_000 }], spans: SPANS }),
    ).toEqual([
      { speaker: 3, startMs: 9000, endMs: 11_000 },
      { speaker: 3, startMs: 30_000, endMs: 32_000 },
    ]);
  });

  it("maps a file offset to the call timeline", () => {
    expect(toCallMs({ spans: SPANS, wavMs: 2500 })).toBe(3500);
    expect(toCallMs({ spans: SPANS, wavMs: 12_000 })).toBe(32_000);
  });

  it("only refines segments the spool covers", () => {
    expect(coversSegment({ spans: SPANS, segment: { startMs: 2000, endMs: 4000 } })).toBe(true);
    expect(coversSegment({ spans: SPANS, segment: { startMs: 15_000, endMs: 20_000 } })).toBe(
      false,
    );
  });
});
