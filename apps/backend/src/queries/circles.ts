import { defineQuery, type QueryResultType } from "@reintersect/database/zero";
import { type } from "arktype";
import { builder } from "@/zero";
import { userHasName } from "./helpers";

export const circleQueries = {
  byId: defineQuery(
    type({
      circleId: "string",
      memberId: "string",
    }),
    ({ args: { circleId, memberId } }) =>
      builder.team
        .where("id", "=", circleId)
        .whereExists("teamMembers", (q) =>
          q
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .whereExists("member", (q) => q.where("deactivated", "=", false)),
        )
        .one(),
  ),
  members: defineQuery(
    type({
      memberId: "string",
      circleSlug: "string",
      searchValue: "string | undefined",
    }),
    ({ args: { memberId, circleSlug, searchValue } }) =>
      builder.teamMember
        .whereExists("team", (q) =>
          q.where("slug", "=", circleSlug).whereExists("teamMembers", (q) =>
            q
              .where("memberId", "=", memberId)
              .where("disabled", "=", false)
              .whereExists("member", (q) => q.where("deactivated", "=", false)),
          ),
        )
        .where("disabled", "=", false)
        .related("member", (q) =>
          (searchValue?.trim()?.length ?? 0) > 0
            ? q.related("user", (q) =>
                q
                  .where(({ or, cmp }) =>
                    or(
                      cmp("firstName", "ILIKE", `%${searchValue}%`),
                      cmp("lastName", "ILIKE", `%${searchValue}%`),
                      cmp("email", "ILIKE", `%${searchValue}%`),
                    ),
                  )
                  .where("firstName", "!=", "null")
                  .where("lastName", "!=", "null"),
              )
            : q.related("user"),
        )
        .orderBy("createdAt", "desc"),
  ),
  findBySlug: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
      teamSlug: "string",
    }),
    ({ args: { memberId, orgId, teamSlug } }) =>
      builder.team
        .where("slug", "=", teamSlug)
        .where("orgId", "=", orgId)
        .whereExists("teamMembers", (q) =>
          q
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .whereExists("member", (q) =>
              q.where("deactivated", "=", false).whereExists("user", userHasName),
            ),
        )
        .one(),
  ),
  meMember: defineQuery(
    type({
      memberId: "string",
      teamSlug: "string",
    }),
    ({ args: { memberId, teamSlug } }) =>
      builder.teamMember
        .where("memberId", "=", memberId)
        .whereExists("team", (q) => q.where("slug", "=", teamSlug))
        .one(),
  ),
  myCircles: defineQuery(
    type({
      memberId: "string",
    }),
    ({ args: { memberId } }) =>
      builder.teamMember
        .where("memberId", "=", memberId)
        .where("disabled", "=", false)
        .whereExists("member", (q) => q.where("deactivated", "=", false))
        .where("teamId", "!=", "null")
        .orderBy("createdAt", "desc")
        .related("team"),
  ),
  postsInCircle: defineQuery(
    type({
      memberId: "string",
      circleSlug: "string",
    }),
    ({ args: { memberId, circleSlug } }) =>
      builder.teamMessageBoardPost
        .whereExists("team", (q) =>
          q
            .whereExists("teamMembers", (q) =>
              q.where("memberId", "=", memberId).where("disabled", "=", false),
            )
            .where("slug", "=", circleSlug),
        )
        .orderBy("createdAt", "desc")
        .related("comments", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("subscribers", (q) =>
              q
                .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
                .one()
                .related("teamMember", (q) => q.where("memberId", "=", memberId).one()),
            ),
        )
        .related("reactions", (q) =>
          q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user"))),
        )
        .related("author", (q) => q.related("user").one())
        .related("subscribers", (q) =>
          q
            .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
            .one()
            .related("teamMember", (q) => q.where("memberId", "=", memberId).one()),
        ),
  ),
  searchMembersNotInCircle: defineQuery(
    type({
      memberId: "string",
      circleSlug: "string",
      searchValue: "string?",
    }),
    ({ args: { memberId, circleSlug, searchValue } }) =>
      builder.member
        .where("id", "!=", memberId)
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
            : userHasName(q),
        )
        .where(({ not, exists }) =>
          not(
            exists("teamMember", (q) =>
              q
                .whereExists("team", (q) => q.where("slug", "=", circleSlug))
                .where("disabled", "=", false),
            ),
          ),
        )
        .related("user")
        .orderBy("createdAt", "desc"),
  ),
  thisCircle: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
      circleSlug: "string",
    }),
    ({ args: { memberId, orgId, circleSlug } }) =>
      builder.team
        .where("slug", "=", circleSlug)
        .where("orgId", "=", orgId)
        .whereExists("teamMembers", (q) =>
          q
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .whereExists("member", (q) => q.where("deactivated", "=", false)),
        )
        .related("teamMembers", (q) =>
          q
            .where("disabled", "=", false)
            .whereExists("member", (q) => q.where("deactivated", "=", false))
            .related("member", (q) => q.related("user").one())
            .where("memberId", "!=", memberId)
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
