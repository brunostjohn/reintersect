import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";

export const CaptureCodingReviewSnapshot = createJob({
  id: "capture-coding-review-snapshot",
  payload: Schema.Struct({ conversationId: Schema.String }),
  run: Effect.fn("jobs.captureCodingReviewSnapshot")(function* ({ conversationId }) {
    const snapshots = yield* CodingReviewSnapshots;

    yield* snapshots.capture(conversationId);
  }),
});
