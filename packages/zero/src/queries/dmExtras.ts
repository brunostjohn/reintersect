import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  activeWorkspace,
  currentMemory,
  hasAccess,
  hasAccessToTeam,
  isMemberFull,
} from "#helpers/index";
import { dmPairOf } from "#mutations/dmExtras/rows";

export const PAIR_MEMORIES_LIMIT = 40;

export const PROMISES_LIMIT = 100;

export const MOVE_REQUESTS_LIMIT = 20;

export const PROMISES_CLOSED_BY_REINTERSECT_LIMIT = 20;

export const PAIR_STATES_LIMIT = 500;

const PersonArgs = Schema.Struct({ personId: Schema.String });

const withPromiseRelations = <TReturn>(q: Query<"memberPromise", LiveSchema, TReturn>) =>
  q
    .related("owner", (owner) => owner.related("user"))
    .related("counterparts", (counterpart) =>
      counterpart.related("member", (member) => member.related("user")),
    );

const openPromises =
  (ctx: SessionCtx) =>
  <TReturn>(q: Query<"memberPromise", LiveSchema, TReturn>) =>
    withPromiseRelations(q.where("organizationId", "=", ctx.orgId).where("status", "=", "open"))
      .orderBy("dueAt", "asc")
      .orderBy("createdAt", "asc")
      .limit(PROMISES_LIMIT);

const closedByReintersect =
  (ctx: SessionCtx, sinceMs: number) =>
  <TReturn>(q: Query<"memberPromise", LiveSchema, TReturn>) =>
    withPromiseRelations(
      q
        .where("organizationId", "=", ctx.orgId)
        .where("statusChangedById", "=", CIRCLE_AGENT_ACTOR_ID)
        .where("statusChangedAt", ">=", sinceMs),
    )
      .orderBy("statusChangedAt", "desc")
      .limit(PROMISES_CLOSED_BY_REINTERSECT_LIMIT);

const betweenPair = (ctx: SessionCtx, personId: string) =>
  builder.memberPromise.where(({ and, or, cmp, exists }) =>
    or(
      and(
        cmp("ownerMemberId", "=", ctx.memberId),
        exists("counterparts", (counterpart) => counterpart.where("memberId", "=", personId)),
      ),
      and(
        cmp("ownerMemberId", "=", personId),
        exists("counterparts", (counterpart) => counterpart.where("memberId", "=", ctx.memberId)),
      ),
    ),
  );

const madeByOrToMe = (ctx: SessionCtx) =>
  builder.memberPromise.where(({ and, or, cmp, exists }) =>
    or(
      and(
        cmp("ownerMemberId", "=", ctx.memberId),
        exists("owner", isMemberFull(ctx), { scalar: true }),
      ),
      exists("counterparts", (counterpart) =>
        counterpart
          .where("memberId", "=", ctx.memberId)
          .whereExists("member", isMemberFull(ctx), { scalar: true }),
      ),
    ),
  );

export const dmExtrasQueries = {
  pairState: defineQuery(PersonArgs, ({ args: { personId }, ctx }) => {
    const pair = dmPairOf(ctx.memberId, personId);

    return builder.dmPairState
      .where("memberAId", "=", pair.memberAId)
      .where("memberBId", "=", pair.memberBId)
      .where("organizationId", "=", ctx.orgId)
      .one();
  }),
  myPairStates: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.dmPairState
      .where("organizationId", "=", ctx.orgId)
      .where(({ or, cmp }) =>
        or(cmp("memberAId", "=", ctx.memberId), cmp("memberBId", "=", ctx.memberId)),
      )
      .orderBy("updatedAt", "desc")
      .limit(PAIR_STATES_LIMIT),
  ),
  pairPromises: defineQuery(PersonArgs, ({ args: { personId }, ctx }) =>
    openPromises(ctx)(betweenPair(ctx, personId)),
  ),
  pairPromisesClosedByReintersect: defineQuery(
    Schema.Struct({ personId: Schema.String, sinceMs: Schema.Number }),
    ({ args: { personId, sinceMs }, ctx }) =>
      closedByReintersect(ctx, sinceMs)(betweenPair(ctx, personId)),
  ),
  promise: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    withPromiseRelations(
      madeByOrToMe(ctx).where("id", "=", id).where("organizationId", "=", ctx.orgId),
    )
      .related("team", (team) => hasAccess(ctx)(team))
      .one(),
  ),
  myPromises: defineQuery(Schema.Struct({}), ({ ctx }) =>
    openPromises(ctx)(
      builder.memberPromise
        .where("ownerMemberId", "=", ctx.memberId)
        .whereExists("owner", isMemberFull(ctx), { scalar: true }),
    ),
  ),
  promisesToMe: defineQuery(Schema.Struct({}), ({ ctx }) =>
    openPromises(ctx)(
      builder.memberPromise.whereExists("counterparts", (counterpart) =>
        counterpart
          .where("memberId", "=", ctx.memberId)
          .whereExists("member", isMemberFull(ctx), { scalar: true }),
      ),
    ),
  ),
  circlePromises: defineQuery(
    Schema.Struct({ teamId: Schema.String }),
    ({ args: { teamId }, ctx }) =>
      openPromises(ctx)(
        builder.memberPromise
          .where("teamId", "=", teamId)
          .where("dueAt", "IS NOT", null)
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
      ),
  ),
  circlePromisesClosedByReintersect: defineQuery(
    Schema.Struct({ teamId: Schema.String, sinceMs: Schema.Number }),
    ({ args: { teamId, sinceMs }, ctx }) =>
      closedByReintersect(
        ctx,
        sinceMs,
      )(
        builder.memberPromise
          .where("teamId", "=", teamId)
          .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
      ),
  ),
  moveRequests: defineQuery(PersonArgs, ({ args: { personId }, ctx }) =>
    builder.dmMoveRequest
      .where("organizationId", "=", ctx.orgId)
      .where(({ and, or, cmp }) =>
        or(
          and(cmp("requesterMemberId", "=", ctx.memberId), cmp("partnerMemberId", "=", personId)),
          and(cmp("requesterMemberId", "=", personId), cmp("partnerMemberId", "=", ctx.memberId)),
        ),
      )
      .related("team")
      .related("requester", (member) => member.related("user"))
      .orderBy("createdAt", "desc")
      .limit(MOVE_REQUESTS_LIMIT),
  ),
  moveRequest: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.dmMoveRequest
      .where("id", "=", id)
      .where("organizationId", "=", ctx.orgId)
      .where(({ or, cmp }) =>
        or(cmp("requesterMemberId", "=", ctx.memberId), cmp("partnerMemberId", "=", ctx.memberId)),
      )
      .related("team")
      .related("requester", (member) => member.related("user"))
      .one(),
  ),
  myFollowUps: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.followUp
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId)
      .where("status", "IN", ["pending", "fired"])
      .orderBy("dueAt", "asc"),
  ),
  pairFollowUps: defineQuery(PersonArgs, ({ args: { personId }, ctx }) =>
    builder.followUp
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId)
      .where("partnerMemberId", "=", personId)
      .where("status", "IN", ["pending", "fired"])
      .orderBy("dueAt", "asc"),
  ),
  pairMemories: defineQuery(PersonArgs, ({ args: { personId }, ctx }) => {
    const pair = dmPairOf(ctx.memberId, personId);

    return currentMemory(builder.agentMemory)
      .where("organizationId", "=", ctx.orgId)
      .where("scopeKind", "=", "pair")
      .where("pairMemberAId", "=", pair.memberAId)
      .where("pairMemberBId", "=", pair.memberBId)
      .whereExists("organization", activeWorkspace(ctx), { scalar: true })
      .orderBy("createdAt", "desc")
      .limit(PAIR_MEMORIES_LIMIT);
  }),
};

export type DmPairStateResult = QueryResultType<typeof dmExtrasQueries.pairState>;

export type DmPairStatesResult = QueryResultType<typeof dmExtrasQueries.myPairStates>;

export type DmPromisesResult = QueryResultType<typeof dmExtrasQueries.pairPromises>;

export type DmPromiseResult = QueryResultType<typeof dmExtrasQueries.promise>;

export type DmMoveRequestsResult = QueryResultType<typeof dmExtrasQueries.moveRequests>;

export type DmFollowUpsResult = QueryResultType<typeof dmExtrasQueries.myFollowUps>;

export type DmPairMemoriesResult = QueryResultType<typeof dmExtrasQueries.pairMemories>;
