import { Effect } from "effect";
import { CaptureCodingReviewSnapshotDefinition } from "#jobDefinitions/captureCodingReviewSnapshot";
import { implementJob } from "#lib/jobs/index";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";

export const CaptureCodingReviewSnapshot = implementJob(CaptureCodingReviewSnapshotDefinition, {
  run: Effect.fn("jobs.captureCodingReviewSnapshot")(function* ({ conversationId }) {
    const snapshots = yield* CodingReviewSnapshots;

    yield* snapshots.capture(conversationId);
  }),
});
