import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Match, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccess,
  inAccessibleTeam,
  visibleComment,
  type WithMemberId,
  withActorIdentity,
} from "#helpers/index";

const withCitedSource =
  (ctx: WithMemberId, ref: string) =>
  <TReturn, TPinned extends string = never>(
    post: Query<"teamMessageBoardPost", LiveSchema, TReturn, TPinned>,
  ) =>
    post
      .whereExists("team", hasAccess(ctx))
      .related("team")
      .related("author", withActorIdentity)
      .related("comments", (q) =>
        visibleComment(ctx)(q).where("id", "=", ref).related("author", withActorIdentity).one(),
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

export const citationQueries = {
  citedSource: defineQuery(
    Schema.Struct({
      kind: Schema.Literal("post", "reply", "resolution_note"),
      ref: Schema.String,
    }),
    ({ args: { kind, ref }, ctx }) => {
      const cited = withCitedSource(ctx, ref);

      return Match.value(kind).pipe(
        Match.when("post", () => cited(builder.teamMessageBoardPost.where("id", "=", ref))),
        Match.when("reply", () =>
          cited(
            builder.teamMessageBoardPost.whereExists("comments", (q) =>
              visibleComment(ctx)(q).where("id", "=", ref),
            ),
          ),
        ),
        Match.when("resolution_note", () =>
          cited(
            builder.teamMessageBoardPost.whereExists("decisions", (q) => q.where("id", "=", ref)),
          ),
        ),
        Match.exhaustive,
      );
    },
  ),
  citedMessage: defineQuery(Schema.Struct({ ref: Schema.String }), ({ args: { ref }, ctx }) =>
    visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", ref))
      .where(({ or, exists }) =>
        or(exists("post", inAccessibleTeam(ctx)), exists("team", hasAccess(ctx))),
      )
      .related("author", withActorIdentity)
      .related("team")
      .related("post", (post) => post.related("team"))
      .related("streamEntry")
      .one(),
  ),
};

export type CitedSourceResult = QueryResultType<typeof citationQueries.citedSource>;
