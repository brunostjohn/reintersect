import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { withDecisionContent, withDecisionRevision } from "#helpers/decision";
import { hasAccess, inAccessibleTeamBySession } from "#helpers/index";
import { ilikeContains, SearchLimitSchema, SearchTermSchema } from "#helpers/search";

const RESOLVED_BY_ME_DECISIONS_DEFAULT_LIMIT = 1;

const ANY_VISIBLE_DECISIONS_DEFAULT_LIMIT = 1;

const SEARCH_TITLES_DEFAULT_LIMIT = 6;

export const decisionQueries = {
  summaryForPost: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPost
        .where("id", "=", postId)
        .whereExists("team", hasAccess(ctx))
        .related("currentDecision", (decision) =>
          decision.related("resolvedBy", (member) => member.related("user")),
        )
        .one(),
  ),
  currentForPost: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      withDecisionContent(
        builder.teamMessageBoardPostDecision.whereExists(
          "currentForPost",
          (post) => post.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
          { scalar: true },
        ),
      ).one(),
  ),
  byId: defineQuery(
    Schema.Struct({ decisionId: Schema.String, postId: Schema.String }),
    ({ args: { decisionId, postId }, ctx }) =>
      withDecisionRevision(
        builder.teamMessageBoardPostDecision
          .where("id", "=", decisionId)
          .where("postId", "=", postId)
          .whereExists(
            "post",
            (post) => inAccessibleTeamBySession(ctx)(post).where("id", "=", postId),
            { scalar: true },
          ),
      ).one(),
  ),
  runById: defineQuery(Schema.Struct({ runId: Schema.String }), ({ args: { runId }, ctx }) =>
    builder.teamMessageBoardPostDecisionRun
      .where("id", "=", runId)
      .whereExists("post", inAccessibleTeamBySession(ctx))
      .related("requestedByMember", (member) => member.related("user").one())
      .related("post", (post) => post.related("team").one())
      .related("decision", (decision) => withDecisionRevision(decision).one())
      .one(),
  ),
  nextForPost: defineQuery(
    Schema.Struct({ createdAfter: Schema.Number, postId: Schema.String }),
    ({ args: { createdAfter, postId }, ctx }) =>
      builder.teamMessageBoardPostDecision
        .where("postId", "=", postId)
        .where("createdAt", ">", createdAfter)
        .whereExists(
          "post",
          (post) => inAccessibleTeamBySession(ctx)(post).where("id", "=", postId),
          { scalar: true },
        )
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc")
        .limit(1)
        .one(),
  ),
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
        .whereExists("post", (post) => post.whereExists("team", hasAccess(ctx)), { flip: false })
        .orderBy("createdAt", "desc")
        .limit(limit ?? ANY_VISIBLE_DECISIONS_DEFAULT_LIMIT),
  ),
  searchTitles: defineQuery(
    Schema.Struct({ search: SearchTermSchema, limit: Schema.optional(SearchLimitSchema) }),
    ({ args: { search, limit }, ctx }) => {
      const pattern = ilikeContains(search);

      return builder.teamMessageBoardPostDecision
        .whereExists("currentForPost", (post) => post.whereExists("team", hasAccess(ctx)))
        .where(({ cmp, or }) =>
          or(cmp("titleText", "ILIKE", pattern), cmp("summaryText", "ILIKE", pattern)),
        )
        .related("currentForPost", (post) => post.related("team").one())
        .orderBy("createdAt", "desc")
        .limit(limit ?? SEARCH_TITLES_DEFAULT_LIMIT);
    },
  ),
};

export type DecisionRunByIdResult = QueryResultType<typeof decisionQueries.runById>;

export type ResolvedByMeDecisionsResult = QueryResultType<typeof decisionQueries.resolvedByMe>;

export type AnyVisibleDecisionsResult = QueryResultType<typeof decisionQueries.anyVisible>;
