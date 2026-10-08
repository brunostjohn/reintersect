import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasName, isAdminOrOwner, isMember, isUser, publicWorkspaceCircle } from "#helpers/index";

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
        q
          .where("deactivated", "=", false)
          .where("userId", "=", ctx.userId)
          .orderBy("createdAt", "desc")
          .related("notifications", (notificationQuery) =>
            notificationQuery
              .where("isRead", "=", false)
              .where("isArchived", "=", false)
              .where("isSnoozed", "=", false)
              .orderBy("createdAt", "desc")
              .limit(1),
          )
          .one(),
      ),
  ),
  orgMembers: defineQuery(
    Schema.Struct({
      limit: Schema.optional(Schema.Number),
      search: Schema.optional(Schema.String),
    }),
    ({ args: { limit, search }, ctx }) => {
      const query = builder.member
        .whereExists(
          "organization",
          (q) =>
            q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
          { scalar: true },
        )
        .whereExists("user", (q) => {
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
            hasName(q),
          );
        })
        .related("user")
        .where("deactivated", "=", false)
        .orderBy("createdAt", "desc");

      if (limit) return query.limit(limit);
      return query;
    },
  ),
  pendingInvitations: defineQuery(
    Schema.Struct({
      limit: Schema.optional(Schema.Number),
      search: Schema.optional(Schema.String),
    }),
    ({ args: { limit, search }, ctx }) => {
      const query = builder.invitation
        .where("organizationId", "=", ctx.orgId)
        .where("status", "=", "pending")
        .where("expiresAt", ">", Date.now())
        .whereExists(
          "organization",
          (q) =>
            q
              .where("id", "=", ctx.orgId)
              .whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
          { scalar: true },
        )
        .orderBy("createdAt", "desc");

      const term = search?.trim();
      const filteredQuery = term ? query.where("email", "ILIKE", `%${term}%`) : query;

      if (limit) return filteredQuery.limit(limit);
      return filteredQuery;
    },
  ),
  circleAgentModels: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isMember(ctx), { scalar: true })
      .related("circleAgentModels")
      .one(),
  ),
  agentChatAutoShare: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isMember(ctx), { scalar: true })
      .related("agentChatAutoShareTeam", publicWorkspaceCircle)
      .one(),
  ),
  agentChatAutoShareCircles: defineQuery(Schema.Undefined, ({ ctx }) =>
    publicWorkspaceCircle(builder.team)
      .where("orgId", "=", ctx.orgId)
      .whereExists("org", (org) => org.whereExists("members", isMember(ctx), { scalar: true }), {
        scalar: true,
      })
      .orderBy("createdAt", "asc"),
  ),
  thisOrg: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isAdminOrOwner(ctx), { scalar: true })
      .one(),
  ),
  workspaceReferralCode: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.inviteCode
      .where("organizationId", "=", ctx.orgId)
      .whereExists(
        "organization",
        (org) => org.whereExists("members", isMember(ctx), { scalar: true }),
        { scalar: true },
      )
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
              (memberQuery) =>
                memberQuery
                  .where("id", "=", ctx.memberId)
                  .where("userId", "=", ctx.userId)
                  .where("deactivated", "=", false)
                  .whereExists("user", isUser(ctx), { scalar: true }),
              { scalar: true },
            ),
        { scalar: true },
      )
      // Keep this inline for Zero readability; this mirrors the canonical subscription policy in
      // apps/backend/src/schema/subscription.ts.
      .where(({ or, and, cmp }) =>
        or(
          cmp("status", "IN", ["active", "past_due"]),
          and(cmp("status", "=", "trialing"), cmp("trialEnd", ">", Date.now())),
        ),
      )
      .orderBy("createdAt", "desc")
      .one(),
  ),
};

export type CurrentOrgResult = QueryResultType<typeof orgQueries.current>;
export type MyOrgsResult = QueryResultType<typeof orgQueries.myOrgs>;
export type OrgMembersResult = QueryResultType<typeof orgQueries.orgMembers>;
export type PendingInvitationsResult = QueryResultType<typeof orgQueries.pendingInvitations>;
export type ThisOrgResult = QueryResultType<typeof orgQueries.thisOrg>;
