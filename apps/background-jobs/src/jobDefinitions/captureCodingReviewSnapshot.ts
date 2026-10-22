import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CaptureCodingReviewSnapshotDefinition = defineJob({
  id: "capture-coding-review-snapshot",
  payload: Schema.Struct({ conversationId: Schema.String }),
});
