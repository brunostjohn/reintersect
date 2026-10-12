import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Match, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, withActorIdentity } from "#helpers/index";

export const citationQueries = {
  citedSource: defineQuery(
    Schema.Struct({
      kind: Schema.Literal("post", "reply", "resolution_note"),
      ref: Schema.String,
    }),
    ({ args: { kind, ref }, ctx }) => {
      const post: Query<"teamMessageBoardPost", LiveSchema> = Match.value(kind).pipe(
        Match.when("post", () => builder.teamMessageBoardPost.where("id", "=", ref)),
        Match.when("reply", () =>
          builder.teamMessageBoardPost.whereExists("comments", (q) => q.where("id", "=", ref)),
        ),
        Match.when("resolution_note", () =>
          builder.teamMessageBoardPost.whereExists("decisions", (q) => q.where("id", "=", ref)),
        ),
        Match.exhaustive,
      );

      return post
        .whereExists("team", hasAccess(ctx))
        .related("team")
        .related("author", withActorIdentity)
        .related("comments", (q) =>
          q.where("id", "=", ref).related("author", withActorIdentity).one(),
        )
        .related("decisions", (q) =>
          q
            .where("id", "=", ref)
            .related("sourceRun", (rq) =>
              rq.related("requestedByMember", (mq) => mq.related("user").one()).one(),
            )
            .one(),
        )
        .one();
    },
  ),
};

export type CitedSourceResult = QueryResultType<typeof citationQueries.citedSource>;
