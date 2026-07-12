import { Schema } from "effect";

export const PersonMentionedInPostPayload = Schema.Struct({
  postId: Schema.String,
  mentionedMemberId: Schema.String,
});

export const PersonMentionedInCommentPayload = Schema.Struct({
  commentId: Schema.String,
  mentionedMemberId: Schema.String,
});

export const PersonMentionedInMessagePayload = Schema.Struct({
  messageId: Schema.String,
  mentionedMemberId: Schema.String,
});

export const MAX_MENTION_RECIPIENTS = 20;
export const MENTION_SCHEDULING_CONCURRENCY = 5;
