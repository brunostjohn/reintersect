import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasNarrowedAccess, visibleComment } from "#helpers/index";

export const REFERENCE_CONTEXTS_PER_POST_MAX = 8;

export const REFERENCE_CONTEXTS_PER_MESSAGE_MAX = 8;

export const referenceContextQueries = {
  forPost: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.referenceContext
      .where("postId", "=", postId)
      .where("status", "=", "ready")
      .whereExists("post", (post) =>
        post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
      )
      .orderBy("updatedAt", "desc")
      .limit(REFERENCE_CONTEXTS_PER_POST_MAX),
  ),
  forMessage: defineQuery(
    Schema.Struct({ messageId: Schema.String }),
    ({ args: { messageId }, ctx }) =>
      builder.referenceContext
        .where("commentId", "=", messageId)
        .where("status", "=", "ready")
        .whereExists(
          "comment",
          (comment) =>
            visibleComment(ctx)(comment.where("id", "=", messageId)).where(({ exists, or }) =>
              or(
                exists("team", hasNarrowedAccess(ctx), { flip: false }),
                exists(
                  "post",
                  (post) => post.whereExists("team", hasNarrowedAccess(ctx), { flip: false }),
                  { flip: false },
                ),
              ),
            ),
          { flip: false },
        )
        .orderBy("updatedAt", "desc")
        .limit(REFERENCE_CONTEXTS_PER_MESSAGE_MAX),
  ),
};

export type ReferenceContextRow = QueryResultType<typeof referenceContextQueries.forPost>[number];
