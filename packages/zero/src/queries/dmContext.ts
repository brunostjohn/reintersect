import type {
  ExpressionBuilder,
  LiveSchema,
  Query,
  QueryResultType,
} from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleNarrowedAgentConversation,
  isTeamMember,
  withConnectionPeers,
} from "#helpers/index";
import { visibleCall } from "#queries/calls";

export const DM_WAITING_CONVERSATIONS_LIMIT = 20;

export const DM_JOINT_DECISIONS_LIMIT = 10;

export const DM_SHARED_AGENT_CHATS_LIMIT = 10;

const PartnerArgs = Schema.Struct({ partnerId: Schema.String });

interface PairScope {
  readonly ctx: SessionCtx;
  readonly partnerId: string;
}

const sharedCircle =
  ({ ctx, partnerId }: PairScope) =>
  <TReturn>(q: Query<"team", LiveSchema, TReturn>) =>
    q
      .where("orgId", "=", ctx.orgId)
      .whereExists("teamMembers", isTeamMember(ctx))
      .whereExists("teamMembers", isTeamMember({ memberId: partnerId }));

const waitingOnPair =
  ({ ctx, partnerId }: PairScope) =>
  <TReturn>(q: Query<"conversationMember", LiveSchema, TReturn>) =>
    q
      .where("waitingOn", "=", true)
      .where(({ cmp, or }) =>
        or(cmp("memberId", "=", ctx.memberId), cmp("memberId", "=", partnerId)),
      );

const onCall =
  (memberId: string) =>
  ({ or, cmp, exists }: ExpressionBuilder<"call", LiveSchema>) =>
    or(
      cmp("createdById", "=", memberId),
      exists("participants", (participant) =>
        participant.where("kind", "=", "member").where("memberId", "=", memberId),
      ),
    );

export const dmContextQueries = {
  sharedCircles: defineQuery(PartnerArgs, ({ args: { partnerId }, ctx }) =>
    withConnectionPeers(sharedCircle({ ctx, partnerId })(builder.team))
      .related("teamMembers", (member) => member.where("memberId", "IN", [ctx.memberId, partnerId]))
      .orderBy("name", "asc"),
  ),
  waitingConversations: defineQuery(PartnerArgs, ({ args: { partnerId }, ctx }) => {
    const scope = { ctx, partnerId };

    return builder.conversationCard
      .whereExists("team", sharedCircle(scope))
      .whereExists("members", waitingOnPair(scope), { flip: true })
      .related("team")
      .related("members", (member) =>
        waitingOnPair(scope)(member).related("member", (person) => person.related("user").one()),
      )
      .orderBy("lastMessageAt", "desc")
      .limit(DM_WAITING_CONVERSATIONS_LIMIT);
  }),
  jointDecisions: defineQuery(PartnerArgs, ({ args: { partnerId }, ctx }) =>
    builder.teamMessageBoardPostDecision
      .whereExists("currentForPost", (post) =>
        post
          .whereExists("team", sharedCircle({ ctx, partnerId }))
          .whereExists("card", (card) =>
            card
              .whereExists("members", (member) => member.where("memberId", "=", ctx.memberId))
              .whereExists("members", (member) => member.where("memberId", "=", partnerId)),
          ),
      )
      .related("currentForPost", (post) => post.related("team").one())
      .related("resolvedBy", (member) => member.related("user").one())
      .orderBy("createdAt", "desc")
      .limit(DM_JOINT_DECISIONS_LIMIT),
  ),
  sharedAgentChats: defineQuery(PartnerArgs, ({ args: { partnerId }, ctx }) =>
    accessibleNarrowedAgentConversation({ memberId: partnerId })(
      accessibleNarrowedAgentConversation(ctx)(
        builder.memberAgentConversation
          .where("organizationId", "=", ctx.orgId)
          .where("archivedAt", "IS", null)
          .where("memberId", "IN", [ctx.memberId, partnerId]),
      ),
    )
      .related("member", (member) => member.related("user").one())
      .orderBy("lastMessageAt", "desc")
      .limit(DM_SHARED_AGENT_CHATS_LIMIT),
  ),
  nextCall: defineQuery(
    Schema.Struct({ partnerId: Schema.String, nowMs: Schema.Number }),
    ({ args: { partnerId, nowMs }, ctx }) =>
      visibleCall(ctx)(builder.call.where("organizationId", "=", ctx.orgId))
        .where(({ or, and, cmp }) =>
          or(
            cmp("status", "=", "live"),
            and(
              cmp("status", "=", "scheduled"),
              or(cmp("scheduledFor", "IS", null), cmp("scheduledFor", ">=", nowMs)),
            ),
          ),
        )
        .where(onCall(ctx.memberId))
        .where(onCall(partnerId))
        .related("team")
        .related("post")
        .related("participants", (participant) =>
          participant.related("member", (member) => member.related("user").one()),
        )
        .orderBy("scheduledFor", "asc")
        .orderBy("createdAt", "asc")
        .one(),
  ),
};

export type DmSharedCirclesResult = QueryResultType<typeof dmContextQueries.sharedCircles>;

export type DmSharedCircleRow = DmSharedCirclesResult[number];

export type DmWaitingConversationsResult = QueryResultType<
  typeof dmContextQueries.waitingConversations
>;

export type DmWaitingConversationRow = DmWaitingConversationsResult[number];

export type DmJointDecisionsResult = QueryResultType<typeof dmContextQueries.jointDecisions>;

export type DmJointDecisionRow = DmJointDecisionsResult[number];

export type DmSharedAgentChatsResult = QueryResultType<typeof dmContextQueries.sharedAgentChats>;

export type DmSharedAgentChatRow = DmSharedAgentChatsResult[number];

export type DmNextCallResult = QueryResultType<typeof dmContextQueries.nextCall>;

export type DmNextCallRow = NonNullable<DmNextCallResult>;
