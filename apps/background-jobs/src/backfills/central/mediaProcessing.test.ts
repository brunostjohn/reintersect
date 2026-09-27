import type { ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { mediaJobState } from "./mediaProcessing";
import { BackfillItemFailed, BackfillQueueUnavailable } from "./types";

const request: ProcessBackfillOptions = {
  scope: { kind: "all" },
  cutoff: new Date("2100-01-01T00:00:00Z"),
  parameters: {},
  target: { kind: "file", id: "target", workspaceIds: [], attributes: {} },
  itemId: "item",
  runId: "run",
  checkpoint: { queue: "transform-image", jobId: "actual-deduplicated-job", itemId: "item" },
};

describe("Backfill media queue checkpoints", () => {
  it.effect("polls the returned deduplication ID and propagates terminal failures", () =>
    Effect.gen(function* () {
      const getJob = vi.fn(() => Promise.resolve({ getState: () => Promise.resolve("failed") }));
      const layer = Layer.succeed(BackgroundJobs, {
        getQueue: () => Effect.succeed({ getJob }),
      } as never);
      const result = yield* Effect.exit(
        mediaJobState(request, "transform-image").pipe(Effect.provide(layer)),
      );

      expect(getJob).toHaveBeenCalledWith("actual-deduplicated-job");
      expect(result).toEqual(Exit.fail(new BackfillItemFailed({ code: "processing_failed" })));
    }),
  );

  it.effect("preserves active work but gives a retry item a fresh dispatch", () =>
    Effect.gen(function* () {
      const getJob = vi.fn(() => Promise.resolve({ getState: () => Promise.resolve("active") }));
      const layer = Layer.succeed(BackgroundJobs, {
        getQueue: () => Effect.succeed({ getJob }),
      } as never);
      const active = yield* mediaJobState(request, "transform-image").pipe(Effect.provide(layer));
      const retry = yield* mediaJobState(
        { ...request, itemId: "retry-item" },
        "transform-image",
      ).pipe(Effect.provide(layer));

      expect(active).toBe("active");
      expect(retry).toBe("not_started");
      expect(getJob).toHaveBeenCalledTimes(1);
    }),
  );
  it.effect("keeps a failed queue observation distinct from terminal work failure", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(BackgroundJobs, {
        getQueue: () => Effect.succeed({ getJob: () => Promise.reject(new Error("offline")) }),
      } as never);
      const result = yield* Effect.exit(
        mediaJobState(request, "transform-image").pipe(Effect.provide(layer)),
      );

      expect(result).toEqual(Exit.fail(new BackfillQueueUnavailable()));
    }),
  );
});
