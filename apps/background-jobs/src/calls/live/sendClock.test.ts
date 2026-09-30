import type { SendClock } from "#calls/live/sendClock";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  EMPTY_SEND_CLOCK,
  MAX_SEND_CHECKPOINTS,
  pruneBefore,
  recordSend,
  wallMsAt,
} from "#calls/live/sendClock";

const ORIGIN_MS = Date.parse("2026-09-24T10:00:00.000Z");
const BATCH_MS = 100;
const TEN_MINUTES_OF_BATCHES = 6000;

const sendBatches = (clock: SendClock, count: number, startWallMs: number) =>
  Array.reduce(Array.range(0, count - 1), clock, (latest, index) =>
    recordSend({ clock: latest, durationMs: BATCH_MS, wallMs: startWallMs + index * BATCH_MS }),
  );

describe("send clock", () => {
  it("keeps at most a minute of checkpoints through ten minutes of silent audio", () => {
    const clock = sendBatches(EMPTY_SEND_CLOCK, TEN_MINUTES_OF_BATCHES, ORIGIN_MS);

    expect(clock.sentMs).toBe(TEN_MINUTES_OF_BATCHES * BATCH_MS);
    expect(clock.checkpoints).toHaveLength(MAX_SEND_CHECKPOINTS);
    expect(Array.head(clock.checkpoints)).toEqual(
      Option.some({ offsetMs: 540_000, wallMs: ORIGIN_MS + 540_000 }),
    );
    expect(wallMsAt(clock, 599_950)).toEqual(Option.some(ORIGIN_MS + 599_950));
  });

  it("maps offsets across a gap in sending to the wall clock of the retained checkpoints", () => {
    const beforeGap = sendBatches(EMPTY_SEND_CLOCK, 2, ORIGIN_MS);
    const clock = sendBatches(beforeGap, 2, ORIGIN_MS + 10_000);

    expect(wallMsAt(clock, 150)).toEqual(Option.some(ORIGIN_MS + 150));
    expect(wallMsAt(clock, 250)).toEqual(Option.some(ORIGIN_MS + 10_050));
  });

  it("drops the checkpoints a final has moved past and keeps the one it started in", () => {
    const clock = sendBatches(EMPTY_SEND_CLOCK, 5, ORIGIN_MS);
    const pruned = pruneBefore(clock, 250);

    expect(Array.map(pruned.checkpoints, ({ offsetMs }) => offsetMs)).toEqual([200, 300, 400]);
    expect(pruned.sentMs).toBe(500);
    expect(wallMsAt(pruned, 250)).toEqual(Option.some(ORIGIN_MS + 250));
  });

  it("leaves the clock alone when a final ends before the first checkpoint", () => {
    const clock = sendBatches(EMPTY_SEND_CLOCK, 3, ORIGIN_MS);

    expect(pruneBefore(clock, -1)).toBe(clock);
  });
});
