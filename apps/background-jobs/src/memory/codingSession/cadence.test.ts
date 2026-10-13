import { describe, expect, it } from "@effect/vitest";
import {
  CODING_SESSION_FINAL_DELAY_MS,
  CODING_SESSION_IDLE_DELAY_MS,
  CODING_SESSION_MIN_DELAY_MS,
  codingSessionExtractionDelay,
} from "./cadence";

const OLDEST_PENDING_AT = new Date("2026-10-12T09:00:00.000Z");
const MINUTE_MS = 60_000;

const minutesAfterOldest = (minutes: number) => OLDEST_PENDING_AT.getTime() + minutes * MINUTE_MS;

describe("codingSessionExtractionDelay", () => {
  it("waits the full idle delay while the oldest pending event is young", () => {
    expect(
      codingSessionExtractionDelay({
        final: false,
        nowMillis: minutesAfterOldest(5),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: CODING_SESSION_IDLE_DELAY_MS, ceilingReached: false });
  });

  it("shrinks the delay so extraction lands an hour after the oldest pending event", () => {
    expect(
      codingSessionExtractionDelay({
        final: false,
        nowMillis: minutesAfterOldest(55),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: 5 * MINUTE_MS, ceilingReached: false });
  });

  it("still coalesces a late backlog once the oldest pending event is over an hour old", () => {
    expect(
      codingSessionExtractionDelay({
        final: false,
        nowMillis: minutesAfterOldest(90),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: CODING_SESSION_MIN_DELAY_MS, ceilingReached: true });
  });

  it("treats the last half minute before the hour as the ceiling", () => {
    expect(
      codingSessionExtractionDelay({
        final: false,
        nowMillis: minutesAfterOldest(59.9),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: CODING_SESSION_MIN_DELAY_MS, ceilingReached: true });
  });

  it("caps an event stamped in the future at the idle delay", () => {
    expect(
      codingSessionExtractionDelay({
        final: false,
        nowMillis: minutesAfterOldest(-30),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: CODING_SESSION_IDLE_DELAY_MS, ceilingReached: false });
  });

  it("flushes a session that ended or is compacting after the short final delay", () => {
    expect(
      codingSessionExtractionDelay({
        final: true,
        nowMillis: minutesAfterOldest(1),
        oldestPendingAt: OLDEST_PENDING_AT,
      }),
    ).toStrictEqual({ delayMs: CODING_SESSION_FINAL_DELAY_MS, ceilingReached: false });
  });
});
