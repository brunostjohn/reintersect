import type { RedisClientService } from "@reintersect/effect/services";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, JSONSchema, Layer, Ref, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { BackfillVideoFileNodesPayload, BackfillVideoFileNodesRpc } from "./backfillVideoFileNodes";

interface EnqueueResult {
  readonly dryRun: boolean;
  readonly jobId: string | null;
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
    BackfillVideoFileNodesRpc.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  const registered = yield* Array.head(yield* Ref.get(runs));

  return (args: object) =>
    Schema.decodeUnknown(BackfillVideoFileNodesPayload)(args).pipe(
      Effect.flatMap((payload) => registered(payload, {} as RetoolContext)),
    );
});

const BackgroundJobsTestLayer = Layer.provideMerge(
  BackgroundJobs.DefaultWithoutDependencies,
  RedisTestLayer,
);

describe("BackfillVideoFileNodes", () => {
  it.effect("registers dryRun as an optional Retool boolean", () =>
    Effect.gen(function* () {
      const retoolArguments = yield* processSchema(
        JSONSchema.make(BackfillVideoFileNodesPayload) as JSONSchema.JsonSchema7Object,
      );

      expect(retoolArguments).toEqual({
        dryRun: expect.objectContaining({ type: "boolean", required: false }),
      });
    }),
  );

  it.scoped("queues a dry run across every workspace by default and dedupes a second click", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;
      const run = yield* registeredRun;

      const first = yield* run({});
      const second = yield* run({});

      const queue = yield* backgroundJobs.getQueue("backfill-video-file-nodes");
      const job = yield* Effect.promise(() => queue.getJob(first.jobId ?? ""));

      expect(first).toEqual({ jobId: expect.any(String), dryRun: true });
      expect(second.jobId).toBe(first.jobId);
      expect(job?.data.payload).toEqual({ dryRun: true });
      expect(yield* Effect.promise(() => queue.getJobCounts("wait", "delayed"))).toEqual({
        delayed: 0,
        wait: 1,
      });
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.scoped("queues a writing run when dryRun is false", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;
      const run = yield* registeredRun;

      const result = yield* run({ dryRun: false });

      const queue = yield* backgroundJobs.getQueue("backfill-video-file-nodes");
      const job = yield* Effect.promise(() => queue.getJob(result.jobId ?? ""));

      expect(result).toEqual({ jobId: expect.any(String), dryRun: false });
      expect(job?.data.payload).toEqual({ dryRun: false });
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );
});
