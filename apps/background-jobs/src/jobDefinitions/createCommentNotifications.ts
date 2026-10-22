import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CreateCommentNotificationsDefinition = defineJob({
  id: "create-comment-notifications",
  payload: Schema.Struct({
    actorId: Schema.String,
    commentId: Schema.String,
    mentionedMemberIds: Schema.Array(Schema.String),
    repliesToId: Schema.optional(Schema.String),
  }),
});
