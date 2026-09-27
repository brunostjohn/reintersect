import { Effect, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { PAGE_RENDER_DRAIN_REQUEST } from "#jobs/backfillPageRenders";
import { makeRpc } from "#retoolRpc/make";
import { OPERATOR_NOTE_FIELDS } from "#rpcs/operatorNote";

export const EnqueuePageRenderBackfillPayload = Schema.Struct(OPERATOR_NOTE_FIELDS);

export const EnqueuePageRenderBackfill = makeRpc({
  name: "EnqueuePageRenderBackfill",
  payload: EnqueuePageRenderBackfillPayload.pipe(Schema.asSchema),
  run: Effect.fn("enqueuePageRenderBackfill")(function* ({ note }) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({ note: note ?? "" });

    const job = yield* schedule("backfill-page-renders", PAGE_RENDER_DRAIN_REQUEST);

    yield* Effect.annotateCurrentSpan({ jobId: job.id });

    return { success: true, jobId: job.id ?? null };
  }, Effect.provide(BackgroundJobs.DefaultWithoutDependencies)),
});
