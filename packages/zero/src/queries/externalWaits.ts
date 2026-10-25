import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { openExternalWaits } from "#helpers/externalWait";
import { hasAccess } from "#helpers/index";

export const PERSON_EXTERNAL_WAITS_MAX = 20;

export const readableExternalWait =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"conversationExternalWait", LiveSchema, TReturn, TPinned>,
  ) =>
    q.where("organizationId", "=", ctx.orgId).whereExists("team", hasAccess(ctx));

const openWaitsOf =
  (ctx: SessionCtx, personId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"conversationExternalWait", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where("personId", "=", personId)
      .where("resolvedAt", "IS", null);

export const externalWaitQueries = {
  externalWaits: defineQuery(
    Schema.Struct({ postId: Schema.String }),
    ({ args: { postId }, ctx }) =>
      openExternalWaits(
        readableExternalWait(ctx)(builder.conversationExternalWait.where("postId", "=", postId)),
      ),
  ),
  externalWaitsForPerson: defineQuery(
    Schema.Struct({ personId: Schema.String }),
    ({ args: { personId }, ctx }) =>
      builder.conversationCard
        .whereExists("team", hasAccess(ctx))
        .whereExists("externalWaits", openWaitsOf(ctx, personId))
        .orderBy("lastMessageAt", "desc")
        .limit(PERSON_EXTERNAL_WAITS_MAX)
        .related("externalWaits", (wait) =>
          openWaitsOf(ctx, personId)(wait).orderBy("since", "asc").related("person"),
        ),
  ),
};

export type ConversationExternalWaitsResult = QueryResultType<
  typeof externalWaitQueries.externalWaits
>;
export type PersonExternalWaitsResult = QueryResultType<
  typeof externalWaitQueries.externalWaitsForPerson
>;
