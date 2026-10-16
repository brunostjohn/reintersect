import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { withAppInvocationHeader } from "#helpers/circleChat";
import { hasAccessToTeam, isActiveMemberByUserId, type SessionCtx } from "#helpers/index";

const AppInvocationsSurfaceArgsSchema = Schema.Union(
  Schema.Struct({ teamId: Schema.String }),
  Schema.Struct({ partnerMemberId: Schema.String }),
);

const callerInvocations = (ctx: SessionCtx) =>
  builder.appInvocation
    .where("organizationId", "=", ctx.orgId)
    .where("invokerMemberId", "=", ctx.memberId)
    .where(({ or, and, cmp }) =>
      or(
        cmp("status", "IN", ["Running", "Deferred"]),
        and(cmp("status", "=", "Failed"), cmp("dismissedAt", "IS", null)),
        and(
          cmp("status", "=", "Answered"),
          cmp("expiresAt", "IS NOT", null),
          cmp("dismissedAt", "IS", null),
        ),
      ),
    );

const othersPublicDeferrals = (ctx: SessionCtx) =>
  builder.appInvocation
    .where("organizationId", "=", ctx.orgId)
    .where("status", "=", "Deferred")
    .where("visibility", "=", "Public")
    .where("invokerMemberId", "!=", ctx.memberId);

export const appInvocationQueries = {
  open: defineQuery(AppInvocationsSurfaceArgsSchema, ({ args, ctx }) => {
    const surface =
      "teamId" in args
        ? callerInvocations(ctx)
            .where("teamId", "=", args.teamId)
            .whereExists("team", hasAccessToTeam(ctx, args.teamId), { scalar: true })
        : callerInvocations(ctx)
            .where("partnerMemberId", "=", args.partnerMemberId)
            .whereExists("invoker", isActiveMemberByUserId(ctx), { scalar: true });

    return surface
      .related("app")
      .related("blocks", (block) => block.where("removedAt", "IS", null))
      .orderBy("createdAt", "asc");
  }),
  publicPending: defineQuery(AppInvocationsSurfaceArgsSchema, ({ args, ctx }) => {
    const surface =
      "teamId" in args
        ? othersPublicDeferrals(ctx)
            .where("teamId", "=", args.teamId)
            .whereExists("team", hasAccessToTeam(ctx, args.teamId), { scalar: true })
        : othersPublicDeferrals(ctx)
            .where("invokerMemberId", "=", args.partnerMemberId)
            .where("partnerMemberId", "=", ctx.memberId)
            .whereExists("partner", isActiveMemberByUserId(ctx), { scalar: true });

    return withAppInvocationHeader(surface).orderBy("createdAt", "asc");
  }),
};

export type AppInvocationsOpenResult = QueryResultType<typeof appInvocationQueries.open>;

export type AppInvocationsOpenRow = AppInvocationsOpenResult[number];

export type AppInvocationsPublicPendingResult = QueryResultType<
  typeof appInvocationQueries.publicPending
>;

export type AppInvocationsPublicPendingRow = AppInvocationsPublicPendingResult[number];

interface AppInvocationExpiry {
  readonly expiresAt: number | null;
}

export const isLiveAppInvocation = ({ expiresAt }: AppInvocationExpiry, nowMs: number) =>
  expiresAt === null || expiresAt > nowMs;
