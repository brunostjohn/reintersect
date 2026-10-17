/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { EvictableJob, RankedJob } from "./queue";
import type { PrefetchPriority } from "./types";
import { evictionVictims, nextWave, strongestPriority } from "./queue";

const ranked = (key: string, priority: PrefetchPriority, seq: number): RankedJob => ({
  key,
  priority,
  seq,
});

const evictable = (
  key: string,
  priority: PrefetchPriority,
  seq: number,
  { held = true, running = false }: { readonly held?: boolean; readonly running?: boolean } = {},
): EvictableJob => ({ key, priority, seq, held, running });

const keys = (jobs: ReadonlyArray<{ readonly key: string }>) => jobs.map(({ key }) => key);

describe("nextWave", () => {
  it("orders intent > visible > likely > background, oldest first within a level", () => {
    const queued = [
      ranked("background-1", "background", 1),
      ranked("likely-3", "likely", 3),
      ranked("visible-4", "visible", 4),
      ranked("likely-2", "likely", 2),
      ranked("intent-5", "intent", 5),
    ];

    expect(keys(nextWave(queued, 5))).toEqual([
      "intent-5",
      "visible-4",
      "likely-2",
      "likely-3",
      "background-1",
    ]);
    expect(keys(nextWave(queued, 2))).toEqual(["intent-5", "visible-4"]);
    expect(nextWave(queued, -1)).toEqual([]);
  });
});

describe("evictionVictims", () => {
  it("evicts released jobs, then the weakest and oldest, intent last, never a running job", () => {
    const jobs = [
      evictable("intent", "intent", 1),
      evictable("running-background", "background", 2, { running: true }),
      evictable("background-old", "background", 3),
      evictable("likely", "likely", 4),
      evictable("released-visible", "visible", 5, { held: false }),
      evictable("background-new", "background", 6),
    ];

    expect(keys(evictionVictims(jobs, 6))).toEqual([
      "released-visible",
      "background-old",
      "background-new",
      "likely",
      "intent",
    ]);
  });
});

describe("strongestPriority", () => {
  it("picks the strongest of a holder set and falls back to background", () => {
    expect(strongestPriority(["background", "visible", "likely"])).toBe("visible");
    expect(strongestPriority([])).toBe("background");
  });
});
