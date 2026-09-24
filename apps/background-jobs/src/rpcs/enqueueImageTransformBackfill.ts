import { Effect, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RECONCILE_DRAIN_REQUEST } from "#jobs/reconcileImageTransforms";
import { makeRpc } from "#retoolRpc/make";
import { OPERATOR_NOTE_FIELDS } from "#rpcs/operatorNote";

export const EnqueueImageTransformBackfillPayload = Schema.Struct(OPERATOR_NOTE_FIELDS);

export const EnqueueImageTransformBackfill = makeRpc({
  name: "EnqueueImageTransformBackfill",
  payload: EnqueueImageTransformBackfillPayload.pipe(Schema.asSchema),
  run: Effect.fn("enqueueImageTransformBackfill")(function* ({ note }) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({ note: note ?? "" });

    const job = yield* schedule("reconcile-image-transforms", RECONCILE_DRAIN_REQUEST);

    yield* Effect.annotateCurrentSpan({ jobId: job.id });

    return { success: true, jobId: job.id ?? null };
  }, Effect.provide(BackgroundJobs.DefaultWithoutDependencies)),
});
