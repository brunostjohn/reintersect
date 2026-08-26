import type { QueryResultType } from "@reintersect/database/zero";
import { UlidSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  hasAccessToTeam,
  hasName,
  isActiveTeamMember,
  isMember,
  isTeamMember,
} from "#helpers/index";

export const circleQueries = {
  byId: defineQuery(
    Schema.Struct({
      circleId: Schema.String,
    }),
    ({ args: { circleId }, ctx }) => hasAccessToTeam(ctx, circleId)(builder.team).one(),
  ),
  members: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      searchValue: Schema.UndefinedOr(Schema.String),
    }),
    ({ args: { circleSlug, searchValue }, ctx }) =>
      isActiveTeamMember(
        builder.teamMember.whereExists(
          "team",
          (q) =>
            bySlug(
              ctx,
              circleSlug,
            )(q).whereExists("teamMembers", isTeamMember(ctx), {
              scalar: true,
            }),
          { scalar: true },
        ),
      )
        .related("member", (q) =>
          q.related("user", (q) =>
            (searchValue?.trim()?.length ?? 0) > 0
              ? q.where(({ or, cmp }) =>
                  or(
                    cmp("firstName", "ILIKE", `%${searchValue}%`),
                    cmp("lastName", "ILIKE", `%${searchValue}%`),
                    cmp("email", "ILIKE", `%${searchValue}%`),
                  ),
                )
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
      .related("team", (q) =>
        q.related("messageBoardActivity", (q) =>
          q.where("actorMemberId", "!=", ctx.memberId).orderBy("id", "desc").one(),
        ),
      ),
  ),
  unseenActivityOutsidePost: defineQuery(
    Schema.Struct({
      afterActivityId: Schema.optional(UlidSchema),
      excludedPostId: Schema.String,
      teamId: Schema.String,
    }),
    ({ args: { afterActivityId, excludedPostId, teamId }, ctx }) => {
      const unseenActivity = builder.teamMessageBoardActivity
        .where("teamId", "=", teamId)
        .where("postId", "!=", excludedPostId)
        .where("actorMemberId", "!=", ctx.memberId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });
      const activityAfterWatermark =
        afterActivityId === undefined
          ? unseenActivity
          : unseenActivity.where("id", ">", afterActivityId);

      return activityAfterWatermark.orderBy("id", "desc").one();
    },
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
          isActiveTeamMember(q)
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
export type SearchMembersNotInCircleResult = QueryResultType<
  typeof circleQueries.searchMembersNotInCircle
>;
export type ThisCircleResult = QueryResultType<typeof circleQueries.thisCircle>;
