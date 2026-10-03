import type { CompactionRow } from "./compactionRow";
import { MANUAL_COMPACTION_STALE_MS } from "@reintersect/zero/mutations";
import { afterAll, describe, expect, it, vi } from "vitest";
import { isCompactionInFlight, isCompactionPending } from "./generationStatus.svelte";

const CLOCK_TICK_MS = 5000;

const STARTED_LONG_AGO_MS = 45 * 60 * 1000;

vi.hoisted(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
});

vi.mock("$app/environment", () => ({ browser: true }));

afterAll(() => {
  vi.useRealTimers();
});

interface PendingRowOptions {
  readonly manual: boolean;
  readonly createdAt: number;
  readonly heartbeatAt: number;
}

const pendingRow = ({ manual, createdAt, heartbeatAt }: PendingRowOptions): CompactionRow => ({
  eventId: "compaction-1",
  createdAt,
  heartbeatAt,
  manual,
  state: { status: "pending" },
});

describe("compaction status", () => {
  it.each([true, false])(
    "keeps a long compaction pending while its heartbeat is fresh (manual: %s)",
    (manual) => {
      const now = Date.now();
      const row = pendingRow({
        manual,
        createdAt: now - STARTED_LONG_AGO_MS,
        heartbeatAt: now - CLOCK_TICK_MS,
      });

      expect(isCompactionPending(row)).toBe(true);
      expect(isCompactionInFlight(row)).toBe(manual);
    },
  );

  it.each([true, false])(
    "stops treating a compaction as pending once its heartbeat goes stale (manual: %s)",
    (manual) => {
      const now = Date.now();
      const row = pendingRow({ manual, createdAt: now, heartbeatAt: now });

      expect(isCompactionPending(row)).toBe(true);

      vi.advanceTimersByTime(MANUAL_COMPACTION_STALE_MS + CLOCK_TICK_MS);

      expect(isCompactionPending(row)).toBe(false);
      expect(isCompactionInFlight(row)).toBe(false);
    },
  );

  it("never treats a finished or missing compaction as pending", () => {
    const now = Date.now();
    const done: CompactionRow = {
      ...pendingRow({ manual: true, createdAt: now, heartbeatAt: now }),
      state: { status: "done", durationMs: 1000 },
    };

    expect(isCompactionPending(done)).toBe(false);
    expect(isCompactionInFlight(done)).toBe(false);
    expect(isCompactionPending(null)).toBe(false);
    expect(isCompactionInFlight(null)).toBe(false);
  });
});
