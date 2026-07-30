import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isMember } from "#helpers/index";

export const mySearches = defineQuery(
  Schema.Struct({
    limit: Schema.optional(Schema.Number),
  }),
  ({ args: { limit }, ctx }) => {
    const base = builder.searchQuery
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isMember(ctx), { scalar: true })
      .related("selectedPost", (q) => q.related("team").related("author", (q) => q.related("user")))
      .related("selectedCircle")
      .related("selectedMember", (q) => q.related("user"))
      .orderBy("createdAt", "desc");

    if (limit) {
      return base.limit(limit);
    }

    return base;
  },
);

export type Search = QueryResultType<typeof mySearches>;
