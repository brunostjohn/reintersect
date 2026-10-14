import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  isAdminOrOwner,
  isMember,
  isTeamMember,
  isUser,
  matchesPersonSearch,
  PaginationDir,
  paginate,
  publicWorkspaceCircle,
  SEARCH_TERM_MAX_LENGTH,
} from "#helpers/index";
import { ilikeContains } from "#helpers/search";

const CREATED_AT_ORDER = ["createdAt", "id"] as const;

const MemberRoleFilter = Schema.Literal("admins", "members");

const SearchArg = Schema.optional(Schema.String.pipe(Schema.maxLength(SEARCH_TERM_MAX_LENGTH)));

const CreatedAtStart = Schema.NullOr(
  Schema.Struct({ id: Schema.String, createdAt: Schema.Number }),
);

const MemberFilterArgs = Schema.Struct({
  search: SearchArg,
  role: Schema.optional(MemberRoleFilter),
  excludeSelf: Schema.optional(Schema.Boolean),
});

const MemberPageArgs = Schema.extend(
  MemberFilterArgs,
  Schema.Struct({ limit: Schema.Number, dir: PaginationDir, start: CreatedAtStart }),
);

const MemberRowArgs = Schema.extend(MemberFilterArgs, Schema.Struct({ id: Schema.String }));

const InvitationPageArgs = Schema.Struct({
  search: SearchArg,
  limit: Schema.Number,
  dir: PaginationDir,
  start: CreatedAtStart,
});

const InvitationRowArgs = Schema.Struct({ search: SearchArg, id: Schema.String });

const CircleInviteSearchArgs = Schema.Struct({
  circleSlug: Schema.String,
  search: SearchArg,
  limit: Schema.Number,
});

type MemberFilter = typeof MemberFilterArgs.Type;

export type MemberRoleFilter = typeof MemberRoleFilter.Type;

const workspaceMembers = (ctx: SessionCtx, { search, role, excludeSelf }: MemberFilter) => {
  const members = builder.member
    .whereExists(
      "organization",
      (q) => q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
      { scalar: true },
    )
    .whereExists("user", matchesPersonSearch(search))
    .where("deactivated", "=", false)
    .related("user");
  const withoutSelf = excludeSelf === true ? members.where("id", "!=", ctx.memberId) : members;

  if (role === "admins") return withoutSelf.where("role", "IN", ["owner", "admin"]);
  if (role === "members") return withoutSelf.where("role", "=", "member");

  return withoutSelf;
};

const pendingInvites = (ctx: SessionCtx, search: string | undefined) => {
  const invites = builder.invitation
    .where("organizationId", "=", ctx.orgId)
    .where("status", "=", "pending")
    .where("expiresAt", ">", Date.now())
    .whereExists(
      "organization",
      (q) =>
        q.where("id", "=", ctx.orgId).whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
      { scalar: true },
    )
    .related("user");
  const term = search?.trim() ?? "";

  return term.length > 0 ? invites.where("email", "ILIKE", ilikeContains(term)) : invites;
};

const activeCircleMembership =
  (ctx: SessionCtx, circleSlug: string) =>
  <TReturn, TPinned extends string = never>(q: Query<"teamMember", LiveSchema, TReturn, TPinned>) =>
    q
      .where("disabled", "=", false)
      .whereExists("team", (team) =>
        bySlug(ctx, circleSlug)(team).whereExists("teamMembers", isTeamMember(ctx)),
      );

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
      inCircleSlug: Schema.optional(Schema.String),
    }),
    ({ args: { limit, search, inCircleSlug }, ctx }) => {
      const members = builder.member
        .whereExists(
          "organization",
          (q) =>
            q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
          { scalar: true },
        )
        .whereExists("user", matchesPersonSearch(search))
        .related("user")
        .where("deactivated", "=", false)
        .orderBy("createdAt", "desc");
      const query =
        inCircleSlug === undefined
          ? members
          : members.whereExists("teamMember", activeCircleMembership(ctx, inCircleSlug));

      if (limit) return query.limit(limit);
      return query;
    },
  ),
  circleInviteSearch: defineQuery(
    CircleInviteSearchArgs,
    ({ args: { circleSlug, search, limit }, ctx }) =>
      workspaceMembers(ctx, { search })
        .related("teamMember", (teamMember) =>
          activeCircleMembership(ctx, circleSlug)(teamMember).one(),
        )
        .orderBy("createdAt", "desc")
        .limit(limit),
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
  memberPage: defineQuery(
    MemberPageArgs,
    ({ args: { search, role, excludeSelf, limit, dir, start }, ctx }) =>
      paginate(workspaceMembers(ctx, { search, role, excludeSelf }), {
        limit,
        dir,
        start,
        orderBy: CREATED_AT_ORDER,
      }),
  ),
  memberRow: defineQuery(MemberRowArgs, ({ args: { id, ...filter }, ctx }) =>
    workspaceMembers(ctx, filter).where("id", "=", id).one(),
  ),
  invitationPage: defineQuery(InvitationPageArgs, ({ args: { search, limit, dir, start }, ctx }) =>
    paginate(pendingInvites(ctx, search), { limit, dir, start, orderBy: CREATED_AT_ORDER }),
  ),
  invitationRow: defineQuery(InvitationRowArgs, ({ args: { search, id }, ctx }) =>
    pendingInvites(ctx, search).where("id", "=", id).one(),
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
export type WorkspaceMemberPageRow = QueryResultType<typeof orgQueries.memberPage>[number];
export type WorkspaceInvitationPageRow = QueryResultType<typeof orgQueries.invitationPage>[number];
export type PendingInvitationsResult = QueryResultType<typeof orgQueries.pendingInvitations>;
export type ThisOrgResult = QueryResultType<typeof orgQueries.thisOrg>;
