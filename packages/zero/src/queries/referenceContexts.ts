import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess } from "#helpers/index";

export const REFERENCE_CONTEXTS_PER_POST_MAX = 8;

export const referenceContextQueries = {
  forPost: defineQuery(Schema.Struct({ postId: Schema.String }), ({ args: { postId }, ctx }) =>
    builder.referenceContext
      .where("postId", "=", postId)
      .where("status", "=", "ready")
      .whereExists(
        "post",
        (post) => post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
        { scalar: true },
      )
      .orderBy("updatedAt", "desc")
      .limit(REFERENCE_CONTEXTS_PER_POST_MAX),
  ),
};

export type ReferenceContextRow = QueryResultType<typeof referenceContextQueries.forPost>[number];
