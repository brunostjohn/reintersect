import type { PageRenderBackfillCursor } from "./pageRenderBackfillScheduling";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { pageRenderContinuationRequest } from "#jobs/backfillPageRenders";
import { PageRenderBackfillScheduler } from "./pageRenderBackfillScheduling";

export const PageRenderBackfillSchedulerLive = Layer.effect(
  PageRenderBackfillScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleNextBatch: Effect.fn("pageRenderBackfill.scheduleNextBatch")(function* (
        after: PageRenderBackfillCursor,
      ) {
        yield* schedule("backfill-page-renders", pageRenderContinuationRequest(after));
      }),
    };
  }),
);
