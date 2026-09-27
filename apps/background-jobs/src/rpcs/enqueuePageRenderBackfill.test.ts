import type { RedisClientService } from "@reintersect/effect/services";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Ref } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { PageRenderBackfillSchedulerLive } from "#services/pageRenderBackfillScheduler";
import { PageRenderBackfillScheduler } from "#services/pageRenderBackfillScheduling";
import { EnqueuePageRenderBackfill } from "./enqueuePageRenderBackfill";

interface EnqueueResult {
  readonly jobId: string | null;
  readonly success: boolean;
}

type RegisteredRun = (
  payload: object,
  context: RetoolContext,
) => Effect.Effect<EnqueueResult, unknown, RedisClientService>;

const registeredRun = Effect.gen(function* () {
  const runs = yield* Ref.make<ReadonlyArray<RegisteredRun>>([]);
  const retool = {
    register: ({ run }: { readonly run: RegisteredRun }) =>
      Ref.update(runs, (current) => [...current, run]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    EnqueuePageRenderBackfill.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  return yield* Array.head(yield* Ref.get(runs));
});

const RedisJobsLayer = Layer.provideMerge(
  BackgroundJobs.DefaultWithoutDependencies,
  RedisTestLayer,
);

describe("EnqueuePageRenderBackfill", () => {
  it.scoped("queues one drain run and dedupes a second click onto the same job", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;
      const run = yield* registeredRun;
      const context = {} as RetoolContext;

      const first = yield* run({}, context);
      const second = yield* run({}, context);

      const queue = yield* backgroundJobs.getQueue("backfill-page-renders");
      const job = yield* Effect.promise(() => queue.getJob(first.jobId ?? ""));

      expect(first).toEqual({ success: true, jobId: expect.any(String) });
      expect(second.jobId).toBe(first.jobId);
      expect(job?.data.payload).toEqual({});
      expect(job?.opts.removeOnFail).toBe(true);
      expect(yield* Effect.promise(() => queue.getJobCounts("wait", "delayed"))).toEqual({
        delayed: 0,
        wait: 1,
      });
    }).pipe(Effect.provide(RedisJobsLayer)),
  );

  it.scoped("queues the next batch beside a held drain with its encoded cursor", () =>
    Effect.gen(function* () {
      const run = yield* registeredRun;
      const backgroundJobs = yield* BackgroundJobs;
      const scheduler = yield* PageRenderBackfillScheduler;

      yield* run({}, {} as RetoolContext);

      yield* scheduler.scheduleNextBatch({
        createdAt: new Date("2026-01-02T03:04:05.000Z"),
        id: "file-99",
      });

      const queue = yield* backgroundJobs.getQueue("backfill-page-renders");
      const waiting = yield* Effect.promise(() => queue.getWaiting());

      expect(Array.map(waiting, ({ data }) => data.payload)).toEqual(
        expect.arrayContaining([
          {},
          { after: { createdAt: "2026-01-02T03:04:05.000Z", id: "file-99" } },
        ]),
      );
      expect(waiting).toHaveLength(2);
    }).pipe(
      Effect.provide(PageRenderBackfillSchedulerLive.pipe(Layer.provideMerge(RedisJobsLayer))),
    ),
  );
});
