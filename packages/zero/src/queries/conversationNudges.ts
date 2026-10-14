import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";

export const conversationNudgeQueries = {
  dismissalsForPost: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      builder.memberConversationNudgeDismissal
        .where("memberId", "=", ctx.memberId)
        .where("postId", "=", postId)
        .where("nudge", "IN", ["decide", "execute"]),
  ),
};
