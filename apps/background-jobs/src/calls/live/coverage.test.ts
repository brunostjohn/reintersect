import { describe, expect, it } from "@effect/vitest";
import { CALL_DEGRADED_GAP_MS, callDegradation, listenCoverage } from "./coverage";

const START_MS = Date.parse("2026-09-22T10:00:00.000Z");
const MINUTE_MS = 60_000;

const at = (minutes: number) => new Date(START_MS + minutes * MINUTE_MS);

const session = (from: number, to: number | null, pausedMs = 0) => ({
  startedAt: at(from),
  endedAt: to === null ? null : at(to),
  pausedMs,
});

describe("listenCoverage", () => {
  it("reports the whole call as uncovered when nobody listened", () => {
    expect(
      listenCoverage({ startedAt: at(0), endedAt: at(10), sessions: [], offRecord: [] }),
    ).toStrictEqual({
      uncoveredMs: 10 * MINUTE_MS,
      pausedMs: 0,
      sessionCount: 0,
    });
  });

  it("counts overlapping sessions once and the gap between them", () => {
    const coverage = listenCoverage({
      startedAt: at(0),
      endedAt: at(10),
      sessions: [session(4, 10), session(0, 3), session(2, 3, 5000)],
      offRecord: [],
    });

    expect(coverage).toStrictEqual({ uncoveredMs: MINUTE_MS, pausedMs: 5000, sessionCount: 3 });
  });

  it("clips sessions to the call and closes an open session at the call end", () => {
    const coverage = listenCoverage({
      startedAt: at(0),
      endedAt: at(10),
      sessions: [session(-2, 1), session(1, null)],
      offRecord: [],
    });

    expect(coverage).toStrictEqual({ uncoveredMs: 0, pausedMs: 0, sessionCount: 2 });
  });

  it("never counts time off the record as a gap, even with nobody listening", () => {
    const coverage = listenCoverage({
      startedAt: at(0),
      endedAt: at(10),
      sessions: [session(0, 4), session(8, 10)],
      offRecord: [
        { startedAt: at(3), endedAt: at(8) },
        { startedAt: at(9), endedAt: null },
      ],
    });

    expect(coverage).toStrictEqual({ uncoveredMs: 0, pausedMs: 0, sessionCount: 2 });
  });

  it("treats a call without recorded bounds as an empty window", () => {
    expect(
      listenCoverage({ startedAt: null, endedAt: null, sessions: [session(0, 5)], offRecord: [] }),
    ).toStrictEqual({ uncoveredMs: 0, pausedMs: 0, sessionCount: 1 });
  });
});

describe("callDegradation", () => {
  const unheard = { uncoveredMs: 10 * MINUTE_MS, pausedMs: 0, sessionCount: 0 };

  it("marks a call nobody listened to as degraded with no gap length", () => {
    expect(callDegradation({ coverage: unheard, listenerExpected: true })).toStrictEqual({
      degraded: true,
      degradedGapMinutes: null,
    });
  });

  it("leaves a call nobody listened to alone when no listener was expected", () => {
    expect(callDegradation({ coverage: unheard, listenerExpected: false })).toStrictEqual({
      degraded: false,
      degradedGapMinutes: null,
    });
  });

  it("stays quiet for gaps up to the threshold", () => {
    expect(
      callDegradation({
        coverage: { uncoveredMs: CALL_DEGRADED_GAP_MS - 1000, pausedMs: 1000, sessionCount: 1 },
        listenerExpected: true,
      }),
    ).toStrictEqual({ degraded: false, degradedGapMinutes: null });
  });

  it("rounds the missing time to whole minutes, counting paused time as missing", () => {
    expect(
      callDegradation({
        coverage: { uncoveredMs: 20_000, pausedMs: 20_000, sessionCount: 1 },
        listenerExpected: true,
      }),
    ).toStrictEqual({ degraded: true, degradedGapMinutes: 1 });
    expect(
      callDegradation({
        coverage: { uncoveredMs: 3 * MINUTE_MS, pausedMs: 20_000, sessionCount: 2 },
        listenerExpected: true,
      }),
    ).toStrictEqual({ degraded: true, degradedGapMinutes: 3 });
  });
});
