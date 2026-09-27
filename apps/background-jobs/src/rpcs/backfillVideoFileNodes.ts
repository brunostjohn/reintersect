import { Effect, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { makeRpc } from "#retoolRpc/make";

const BACKFILL_VIDEO_FILE_NODES_DEDUPLICATION_ID = "backfill-video-file-nodes:all";

export const BackfillVideoFileNodesPayload = Schema.Struct({
  dryRun: Schema.optionalWith(
    Schema.Boolean.annotations({
      title: "dryRun",
      description: "Whether to count the rewrites without writing or scheduling anything",
    }),
    { default: () => true },
  ),
});

export const BackfillVideoFileNodesRpc = makeRpc({
  name: "BackfillVideoFileNodes",
  payload: BackfillVideoFileNodesPayload.pipe(Schema.asSchema),
  run: Effect.fn("backfillVideoFileNodes")(function* ({ dryRun }) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({ dryRun });

    const job = yield* schedule("backfill-video-file-nodes", {
      payload: { dryRun },
      deduplication: { id: BACKFILL_VIDEO_FILE_NODES_DEDUPLICATION_ID },
    });

    yield* Effect.annotateCurrentSpan({ jobId: job.id });

    return { jobId: job.id ?? null, dryRun };
  }, Effect.provide(BackgroundJobs.DefaultWithoutDependencies)),
});
