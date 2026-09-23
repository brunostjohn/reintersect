import type { QueryResultType } from "@reintersect/database/zero";
import type { WithMemberId, WithUserId } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversation, hasAccess, isMember } from "#helpers/index";
import { SearchSurfaceSchema } from "#helpers/search";

const SearchHistoryArgs = Schema.Struct({
  limit: Schema.optional(Schema.Number),
  surface: Schema.optional(SearchSurfaceSchema),
});

const ownSearches = (
  ctx: WithMemberId & WithUserId,
  { limit, surface }: typeof SearchHistoryArgs.Type,
) => {
  const base = builder.searchQuery
    .where("memberId", "=", ctx.memberId)
    .whereExists("member", isMember(ctx), { scalar: true })
    .orderBy("createdAt", "desc");
  const scoped = surface ? base.where("surface", "=", surface) : base;

  return limit ? scoped.limit(limit) : scoped;
};

export const mySearchHistory = defineQuery(SearchHistoryArgs, ({ args, ctx }) =>
  ownSearches(ctx, args),
);

export const mySearches = defineQuery(SearchHistoryArgs, ({ args, ctx }) =>
  ownSearches(ctx, args)
    .related("selectedPost", (post) =>
      post
        .whereExists("team", hasAccess(ctx))
        .related("team")
        .related("author", (author) => author.related("user")),
    )
    .related("selectedCircle")
    .related("selectedMember", (member) => member.related("user"))
    .related("selectedDecision", (decision) =>
      decision
        .whereExists("post", (post) => post.whereExists("team", hasAccess(ctx)))
        .related("post", (post) => post.related("team")),
    )
    .related("selectedFileUpload", (file) =>
      file.where(({ and, cmp, exists, or }) =>
        or(
          and(cmp("memberId", "=", ctx.memberId), cmp("agentConversationId", "IS", null)),
          exists("agentConversation", accessibleAgentConversation(ctx)),
        ),
      ),
    )
    .related("selectedAgentConversation", accessibleAgentConversation(ctx)),
);

export type Search = QueryResultType<typeof mySearches>;
