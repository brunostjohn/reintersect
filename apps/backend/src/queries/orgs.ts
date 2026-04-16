import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import { isAdminOrOwner, isMember, isUser } from "@/zero/helpers";

export const orgQueries = {
  current: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization.whereExists("members", isMember(ctx), { scalar: true }).one(),
  ),
  myOrgs: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization
      .whereExists("members", (q) =>
        q.whereExists("user", isUser(ctx), { scalar: true }).where("deactivated", "=", false),
      )
      .related("members", (q) =>
        q.where("deactivated", "=", false).where("id", "=", ctx.memberId).one(),
      ),
  ),
  orgMembers: defineQuery(
    Schema.Struct({
      search: Schema.UndefinedOr(Schema.String),
    }),
    ({ args: { search }, ctx }) =>
      builder.member
        .whereExists(
          "organization",
          (q) =>
            q
              .where("id", "=", ctx.orgId)
              .whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
          { scalar: true },
        )
        .related("user", (q) => {
          const base = q.where("firstName", "!=", "null").where("lastName", "!=", "null");
          const terms = search?.trim().split(/\s+/).filter(Boolean) ?? [];
          return terms.reduce(
            (acc, term) =>
              acc.where(({ or, cmp }) =>
                or(
                  cmp("firstName", "ILIKE", `%${term}%`),
                  cmp("lastName", "ILIKE", `%${term}%`),
                  cmp("email", "ILIKE", `%${term}%`),
                ),
              ),
            base,
          );
        })
        .where("deactivated", "=", false)
        .orderBy("createdAt", "desc"),
  ),
  thisOrg: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isAdminOrOwner(ctx), { scalar: true })
      .one(),
  ),
  subscriptions: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.subscription
      .where("referenceId", "=", ctx.orgId)
      .whereExists(
        "organization",
        (q) =>
          q
            .where("id", "=", ctx.orgId)
            .whereExists(
              "members",
              (q) =>
                q
                  .where("id", "=", ctx.memberId)
                  .where("userId", "=", ctx.userId)
                  .where("deactivated", "=", false)
                  .whereExists("user", isUser(ctx), { scalar: true }),
              { scalar: true },
            ),
        { scalar: true },
      )
      .where("status", "IN", ["active", "past_due", "cancelled"])
      .orderBy("createdAt", "desc")
      .one(),
  ),
};

export type CurrentOrgResult = QueryResultType<typeof orgQueries.current>;
export type MyOrgsResult = QueryResultType<typeof orgQueries.myOrgs>;
export type OrgMembersResult = QueryResultType<typeof orgQueries.orgMembers>;
export type ThisOrgResult = QueryResultType<typeof orgQueries.thisOrg>;
