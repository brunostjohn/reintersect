import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RemoveCommentSubtreeArtifactsDefinition = defineJob({
  id: "remove-comment-subtree-artifacts",
  payload: Schema.Struct({
    commentIds: Schema.Array(Schema.String),
  }),
  concurrency: 1,
});
