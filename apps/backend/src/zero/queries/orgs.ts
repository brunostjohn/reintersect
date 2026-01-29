import { defineQuery, QueryResultType } from "@rocicorp/zero";
import { builder } from "..";
import { type } from "arktype";

export const orgQueries = {
  current: defineQuery(
    type({
      memberId: "string",
    }),
    ({ args: { memberId } }) =>
      builder.organization
        .whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .one()
  ),
  myOrgs: defineQuery(
    type({
      userId: "string",
      memberId: "string",
    }),
    ({ args: { userId, memberId } }) =>
      builder.organization
        .whereExists("members", (q) =>
          q
            .whereExists("user", (q) =>
              q
                .where("id", "=", userId)
                .where("firstName", "!=", "null")
                .where("lastName", "!=", "null")
            )
            .where("deactivated", "=", false)
        )
        .related("members", (q) =>
          q.where("deactivated", "=", false).where("id", "=", memberId).one()
        )
  ),
  orgMembers: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
      search: "string | undefined",
    }),
    ({ args: { memberId, orgId, search } }) =>
      builder.member
        .whereExists("organization", (q) =>
          q.where("id", "=", orgId).whereExists("members", (q) =>
            q
              .where("id", "=", memberId)
              .where("deactivated", "=", false)
              .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
          )
        )
        .related("user", (q) =>
          (search?.trim()?.length ?? 0) > 0
            ? q
                .where(({ or, cmp }) =>
                  or(
                    cmp("firstName", "ILIKE", `%${search}%`),
                    cmp("lastName", "ILIKE", `%${search}%`),
                    cmp("email", "ILIKE", `%${search}%`)
                  )
                )
                .where("firstName", "!=", "null")
                .where("lastName", "!=", "null")
            : q.where("firstName", "!=", "null").where("lastName", "!=", "null")
        )
        .where("deactivated", "=", false)
        .orderBy("createdAt", "desc")
  ),
  thisOrg: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
    }),
    ({ args: { memberId, orgId } }) =>
      builder.organization
        .where("id", "=", orgId)
        .whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
        )
        .one()
  ),
  subscriptions: defineQuery(
    type({
      orgId: "string",
      memberId: "string",
    }),
    ({ args: { orgId, memberId }, ctx: { userId } }) =>
      builder.subscription
        .where("referenceId", "=", orgId)
        .whereExists("organization", (q) =>
          q.where("id", "=", orgId).whereExists("members", (q) =>
            q
              .where("id", "=", memberId)
              .where("userId", "=", userId)
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
        )
        .where("status", "IN", ["active", "past_due", "cancelled"])
        .orderBy("createdAt", "desc")
        .one()
  ),
};

export type CurrentOrgResult = QueryResultType<typeof orgQueries.current>;
export type MyOrgsResult = QueryResultType<typeof orgQueries.myOrgs>;
export type OrgMembersResult = QueryResultType<typeof orgQueries.orgMembers>;
export type ThisOrgResult = QueryResultType<typeof orgQueries.thisOrg>;
