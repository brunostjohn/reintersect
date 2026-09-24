import type { RedisClientService } from "@reintersect/effect/services";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Ref } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { EnqueueImageTransformBackfill } from "./enqueueImageTransformBackfill";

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
    EnqueueImageTransformBackfill.layer.pipe(
      Layer.provide(Layer.succeed(RetoolRPCService, retool)),
    ),
  );

  return yield* Array.head(yield* Ref.get(runs));
});

describe("EnqueueImageTransformBackfill", () => {
  it.scoped("queues one drain run and dedupes a second click onto the same job", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;
      const run = yield* registeredRun;
      const context = {} as RetoolContext;

      const first = yield* run({}, context);
      const second = yield* run({}, context);

      const queue = yield* backgroundJobs.getQueue("reconcile-image-transforms");
      const job = yield* Effect.promise(() => queue.getJob(first.jobId ?? ""));

      expect(first).toEqual({ success: true, jobId: expect.any(String) });
      expect(second.jobId).toBe(first.jobId);
      expect(job?.data.payload).toEqual({ drain: true });
      expect(yield* Effect.promise(() => queue.getJobCounts("wait", "delayed"))).toEqual({
        delayed: 0,
        wait: 1,
      });
    }).pipe(
      Effect.provide(Layer.provideMerge(BackgroundJobs.DefaultWithoutDependencies, RedisTestLayer)),
    ),
  );
});
