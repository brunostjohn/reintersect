import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import {
  bySlug,
  hasName,
  isMember,
  isTeamMember,
  myPostSub,
  paginateOptional,
  postReactions,
  topCommenters,
  WithPagination,
} from "@/zero/helpers";

export const circleQueries = {
  byId: defineQuery(
    Schema.Struct({
      circleId: Schema.String,
    }),
    ({ args: { circleId }, ctx }) =>
      builder.team
        .where("id", "=", circleId)
        .whereExists("teamMembers", isTeamMember(ctx), { scalar: true })
        .one(),
  ),
  members: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      searchValue: Schema.UndefinedOr(Schema.String),
    }),
    ({ args: { circleSlug, searchValue }, ctx }) =>
      builder.teamMember
        .whereExists(
          "team",
          (q) =>
            bySlug(
              ctx,
              circleSlug,
            )(q).whereExists("teamMembers", isTeamMember(ctx), {
              scalar: true,
            }),
          { scalar: true },
        )
        .where("disabled", "=", false)
        .related("member", (q) =>
          q.related("user", (q) =>
            (searchValue?.trim()?.length ?? 0) > 0
              ? q
                  .where(({ or, cmp }) =>
                    or(
                      cmp("firstName", "ILIKE", `%${searchValue}%`),
                      cmp("lastName", "ILIKE", `%${searchValue}%`),
                      cmp("email", "ILIKE", `%${searchValue}%`),
                    ),
                  )
                  .where("firstName", "!=", "null")
                  .where("lastName", "!=", "null")
              : q,
          ),
        )
        .orderBy("createdAt", "desc"),
  ),
  findBySlug: defineQuery(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    ({ args: { teamSlug }, ctx }) =>
      builder.team
        .where("slug", "=", teamSlug)
        .where("orgId", "=", ctx.orgId)
        .whereExists(
          "teamMembers",
          (q) =>
            q
              .where("memberId", "=", ctx.memberId)
              .where("disabled", "=", false)
              .whereExists("member", isMember(ctx), { scalar: true }),
          { scalar: true },
        )
        .one(),
  ),
  meMember: defineQuery(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    ({ args: { teamSlug }, ctx }) =>
      builder.teamMember
        .where("memberId", "=", ctx.memberId)
        .whereExists("team", bySlug(ctx, teamSlug), { scalar: true })
        .one(),
  ),
  myCircles: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.teamMember
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists(
        "member",
        (q) => q.where("id", "=", ctx.memberId).where("deactivated", "=", false),
        { scalar: true },
      )
      .where("teamId", "!=", "null")
      .orderBy("createdAt", "desc")
      .related("team"),
  ),
  postsInCircle: defineQuery(
    Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { circleSlug, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardPost
          .whereExists(
            "team",
            (q) =>
              bySlug(
                ctx,
                circleSlug,
              )(q).whereExists("teamMembers", isTeamMember(ctx), {
                scalar: true,
              }),
            { scalar: true },
          )
          .related("reactions", postReactions)
          .related("author", (q) => q.related("user").one())
          .related("subscribers", myPostSub(ctx))
          .related("topCommenters", topCommenters),
        { limit, dir, start },
      ),
  ),
  postById: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      id: Schema.String,
    }),
    ({ args: { circleSlug, id }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists(
          "team",
          (q) =>
            bySlug(
              ctx,
              circleSlug,
            )(q).whereExists("teamMembers", isTeamMember(ctx), {
              scalar: true,
            }),
          { scalar: true },
        )
        .related("reactions", postReactions)
        .related("author", (q) => q.related("user").one())
        .related("subscribers", myPostSub(ctx))
        .related("topCommenters", topCommenters)
        .where("id", "=", id)
        .one(),
  ),
  searchMembersNotInCircle: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      searchValue: Schema.optional(Schema.String),
    }),
    ({ args: { circleSlug, searchValue }, ctx }) =>
      builder.member
        .where("id", "!=", ctx.memberId)
        .where("deactivated", "=", false)
        .whereExists("user", (q) =>
          (searchValue?.trim()?.length ?? 0) > 0
            ? q.where(({ or, cmp }) =>
                or(
                  cmp("firstName", "ILIKE", `%${searchValue}%`),
                  cmp("lastName", "ILIKE", `%${searchValue}%`),
                  cmp("email", "ILIKE", `%${searchValue}%`),
                ),
              )
            : hasName(q),
        )
        .where(({ not, exists }) =>
          not(
            exists(
              "teamMember",
              (q) =>
                q
                  .whereExists("team", bySlug(ctx, circleSlug), { scalar: true })
                  .where("disabled", "=", false),
              { scalar: true },
            ),
          ),
        )
        .related("user")
        .orderBy("createdAt", "desc"),
  ),
  thisCircle: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
    }),
    ({ args: { circleSlug }, ctx }) =>
      builder.team
        .where("slug", "=", circleSlug)
        .where("orgId", "=", ctx.orgId)
        .whereExists("teamMembers", isTeamMember(ctx), { scalar: true })
        .related("teamMembers", (q) =>
          q
            .where("disabled", "=", false)
            .whereExists("member", (q) => q.where("deactivated", "=", false))
            .related("member", (q) => q.related("user").one())
            .where("memberId", "!=", ctx.memberId)
            .orderBy("createdAt", "desc"),
        )
        .one(),
  ),
};

export type CircleByIdResult = QueryResultType<typeof circleQueries.byId>;
export type CircleMembersResult = QueryResultType<typeof circleQueries.members>;
export type FindCircleBySlugResult = QueryResultType<typeof circleQueries.findBySlug>;
export type MeMemberResult = QueryResultType<typeof circleQueries.meMember>;
export type MyCirclesResult = QueryResultType<typeof circleQueries.myCircles>;
export type PostsInCircleResult = QueryResultType<typeof circleQueries.postsInCircle>;
export type SearchMembersNotInCircleResult = QueryResultType<
  typeof circleQueries.searchMembersNotInCircle
>;
export type ThisCircleResult = QueryResultType<typeof circleQueries.thisCircle>;
