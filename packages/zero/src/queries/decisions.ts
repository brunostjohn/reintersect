import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess } from "#helpers/index";

const RESOLVED_BY_ME_DECISIONS_DEFAULT_LIMIT = 1;

const ANY_VISIBLE_DECISIONS_DEFAULT_LIMIT = 1;

export const decisionQueries = {
  resolvedByMe: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      builder.teamMessageBoardPostDecision
        .where("resolvedById", "=", ctx.memberId)
        .whereExists("post", (post) => post.whereExists("team", hasAccess(ctx)))
        .orderBy("createdAt", "desc")
        .limit(limit ?? RESOLVED_BY_ME_DECISIONS_DEFAULT_LIMIT),
  ),
  anyVisible: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      builder.teamMessageBoardPostDecision
        .whereExists("post", (post) => post.whereExists("team", hasAccess(ctx)))
        .orderBy("createdAt", "desc")
        .limit(limit ?? ANY_VISIBLE_DECISIONS_DEFAULT_LIMIT),
  ),
};

export type ResolvedByMeDecisionsResult = QueryResultType<typeof decisionQueries.resolvedByMe>;

export type AnyVisibleDecisionsResult = QueryResultType<typeof decisionQueries.anyVisible>;
