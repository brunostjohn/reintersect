import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isAdminOrOwner, isMember } from "#helpers/index";

const memberWorkspace =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    organization: Query<"organization", LiveSchema, TReturn, TPinned>,
  ) =>
    organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isMember(ctx), { scalar: true });

const administeredWorkspace =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    organization: Query<"organization", LiveSchema, TReturn, TPinned>,
  ) =>
    organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isAdminOrOwner(ctx), { scalar: true });

export const modelPoolQueries = {
  workspaceAccounts: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.thirdPartyModelAuth
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", administeredWorkspace(ctx), { scalar: true })
      .related("scopedLimits")
      .related("connectedByMember", (member) => member.related("user"))
      .orderBy("createdAt", "asc"),
  ),
  shares: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.workspaceModelShare
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", memberWorkspace(ctx), { scalar: true })
      .whereExists("sharedByMember", (member) =>
        member.where("organizationId", "=", ctx.orgId).where("deactivated", "=", false),
      )
      .where(({ cmp, exists, or }) =>
        or(
          cmp("sharedByMemberId", "=", ctx.memberId),
          exists("organization", administeredWorkspace(ctx)),
        ),
      )
      .related("auth", (auth) => auth.related("scopedLimits"))
      .related("sharedByMember", (member) => member.related("user"))
      .orderBy("createdAt", "asc"),
  ),
  status: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.workspaceModelPoolStatus
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", memberWorkspace(ctx), { scalar: true })
      .one(),
  ),
};

export type WorkspaceModelAccountRow = QueryResultType<
  typeof modelPoolQueries.workspaceAccounts
>[number];

export type WorkspaceModelShareRow = QueryResultType<typeof modelPoolQueries.shares>[number];

export type WorkspaceModelPoolStatusResult = QueryResultType<typeof modelPoolQueries.status>;
