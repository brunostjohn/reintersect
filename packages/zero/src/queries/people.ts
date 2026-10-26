import type {
  ExpressionBuilder,
  LiveSchema,
  Query,
  QueryResultType,
} from "@reintersect/database/zero";
import { Array, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { withAppInvocationHeader } from "#helpers/circleChat";
import {
  directHostedBlocks,
  hasAccess,
  hasName,
  isActive,
  isActiveMemberByUserId,
  isMember,
  isTeamMember,
  isUser,
  PaginationDir,
  paginate,
  publishedDirectMessage,
  SEARCH_TERM_MAX_LENGTH,
  type SessionCtx,
  visibleDirectMessage,
  WithPagination,
  withMemberPresence,
} from "#helpers/index";
import { ilikeContains } from "#helpers/search";
import { searchTerms } from "#helpers/user";
import { voiceMemoPreviews } from "#helpers/voiceMemo";
import { DM_MOVE_MESSAGES_MAX } from "#mutations/dmExtras/systemData";
import { directStagedMessageQueries } from "#queries/stagedMessages";

export const PEOPLE_CO_ACTIVITY_LIMIT = 500;

export const PEOPLE_MENTIONS_LIMIT = 200;

const EVERYONE_ORDER = ["sortName", "id"] as const;

const DM_MESSAGE_ORDER = ["createdAt", "id"] as const;

const EveryoneSearchArg = Schema.optional(
  Schema.String.pipe(Schema.maxLength(SEARCH_TERM_MAX_LENGTH)),
);

const EveryonePageArgs = Schema.Struct({
  search: EveryoneSearchArg,
  limit: Schema.Number,
  dir: PaginationDir,
  start: Schema.NullOr(Schema.Struct({ id: Schema.String, sortName: Schema.String })),
});

const EveryoneRowArgs = Schema.Struct({ search: EveryoneSearchArg, id: Schema.String });

const withPersonSignals =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", LiveSchema, TReturn, TPinned>) =>
    withMemberPresence(q)
      .related("user")
      .related("fromConversations", (conversation) =>
        conversation
          .where("toMemberId", "=", ctx.memberId)
          .whereExists("toMember", (member) => isActive(member.where("id", "=", ctx.memberId)), {
            scalar: true,
          }),
      )
      .related("fromChatMessages", (message) =>
        visibleDirectMessage(ctx)(message)
          .where("toMemberId", "=", ctx.memberId)
          .orderBy("createdAt", "desc")
          .limit(1)
          .one(),
      )
      .related("toChatMessages", (message) =>
        visibleDirectMessage(ctx)(message)
          .where("fromMemberId", "=", ctx.memberId)
          .orderBy("createdAt", "desc")
          .limit(1)
          .one(),
      )
      .related("pinnedBy", (pin) => pin.where("memberId", "=", ctx.memberId).one());

const matchesEveryoneSearch =
  (search: string | undefined) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", LiveSchema, TReturn, TPinned>) =>
    Array.reduce(searchTerms(search), q, (query, term) =>
      query.where(({ cmp, or }) =>
        or(
          cmp("sortName", "ILIKE", ilikeContains(term)),
          cmp("subtitle", "ILIKE", ilikeContains(term)),
        ),
      ),
    );

const everyoneElse = (ctx: SessionCtx, search: string | undefined) =>
  withPersonSignals(ctx)(
    matchesEveryoneSearch(search)(
      builder.member
        .where("organizationId", "=", ctx.orgId)
        .where("id", "!=", ctx.memberId)
        .where("deactivated", "=", false)
        .whereExists(
          "organization",
          (q) =>
            q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
          { scalar: true },
        )
        .whereExists("user", hasName),
    ),
  );

interface DirectMessagePair {
  readonly ctx: SessionCtx;
  readonly personId: string;
}

const withDirectMessageBody =
  ({ ctx, personId }: DirectMessagePair) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberChatMessage", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .related("fromMember", (member) => member.related("user"))
      .related("toMember", (member) => member.related("user"))
      .related("reactions", (reaction) =>
        reaction.orderBy("createdAt", "asc").related("member", (member) => member.related("user")),
      )
      .related("agentReactions", (reaction) => reaction.orderBy("createdAt", "asc"))
      .related("attachments", (file) =>
        file.where("status", "=", "Uploaded").orderBy("createdAt", "asc"),
      )
      .related("voiceMemos", voiceMemoPreviews)
      .related("call")
      .related("appInvocationResult", withAppInvocationHeader)
      .related("integrationBlocks", directHostedBlocks(ctx))
      .related("replyToMessage", (reply) =>
        visibleDirectMessage(ctx)(reply)
          .where(({ or, and, cmp }) =>
            or(
              and(cmp("fromMemberId", "=", ctx.memberId), cmp("toMemberId", "=", personId)),
              and(cmp("fromMemberId", "=", personId), cmp("toMemberId", "=", ctx.memberId)),
            ),
          )
          .related("fromMember", (member) => member.related("user"))
          .related("appInvocationResult", (invocation) => invocation.related("app")),
      );

const directMessagesWith =
  (ctx: SessionCtx, personId: string) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"memberChatMessage", LiveSchema>) =>
    or(
      and(
        cmp("fromMemberId", "=", ctx.memberId),
        cmp("toMemberId", "=", personId),
        exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("toMember", (member) => isActive(member.where("id", "=", personId)), {
          scalar: true,
        }),
      ),
      and(
        cmp("fromMemberId", "=", personId),
        cmp("toMemberId", "=", ctx.memberId),
        exists("fromMember", (member) => isActive(member.where("id", "=", personId)), {
          scalar: true,
        }),
        exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
      ),
    );

const ownDirectMessage =
  (ctx: SessionCtx) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"memberChatMessage", LiveSchema>) =>
    or(
      and(
        cmp("fromMemberId", "=", ctx.memberId),
        exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("toMember", (member) => isActive(member)),
      ),
      and(
        cmp("toMemberId", "=", ctx.memberId),
        exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("fromMember", (member) => isActive(member)),
      ),
    );

export const personQueries = {
  ...directStagedMessageQueries,
  sharedCircles: defineQuery(
    Schema.Struct({ memberId: Schema.String }),
    ({ args: { memberId }, ctx }) =>
      hasAccess(ctx)(builder.team.whereExists("teamMembers", isTeamMember({ memberId }))).orderBy(
        "name",
        "asc",
      ),
  ),
  person: defineQuery(
    Schema.Struct({
      memberId: Schema.String,
    }),
    ({ args: { memberId }, ctx }) =>
      builder.member
        .one()
        .where("organizationId", "=", ctx.orgId)
        .where("deactivated", "=", false)
        .where("id", "=", memberId)
        .whereExists("user", hasName)
        .related("user")
        .related("presence"),
  ),
  messagesWithPerson: defineQuery(
    Schema.Struct({
      personId: Schema.String,
    }),
    ({ args: { personId }, ctx }) =>
      publishedDirectMessage(builder.memberChatMessage.where(directMessagesWith(ctx, personId)))
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"))
        .related("reactions", (q) =>
          q.orderBy("createdAt", "asc").related("member", (q) => q.related("user")),
        )
        .orderBy("createdAt", "asc"),
  ),
  messagesPaginated: defineQuery(
    Schema.Struct({ personId: Schema.String }).pipe(WithPagination()),
    ({ args: { personId, dir, start, limit }, ctx }) =>
      paginate(
        withDirectMessageBody({ ctx, personId })(
          publishedDirectMessage(builder.memberChatMessage).where(({ or, and, exists }) =>
            or(
              and(
                exists("fromMember", (q) => isActive(q.where("id", "=", ctx.memberId)), {
                  scalar: true,
                }),
                exists("toMember", (q) => isActive(q.where("id", "=", personId)), {
                  scalar: true,
                }),
              ),
              and(
                exists("fromMember", (q) => isActive(q.where("id", "=", personId)), {
                  scalar: true,
                }),
                exists("toMember", (q) => isActive(q.where("id", "=", ctx.memberId)), {
                  scalar: true,
                }),
              ),
            ),
          ),
        ),
        { limit, dir, start, orderBy: DM_MESSAGE_ORDER },
      ),
  ),
  messageCursorsPaginated: defineQuery(
    Schema.Struct({ personId: Schema.String }).pipe(WithPagination()),
    ({ args: { personId, dir, start, limit }, ctx }) =>
      paginate(
        publishedDirectMessage(builder.memberChatMessage.where(directMessagesWith(ctx, personId))),
        {
          limit,
          dir,
          start,
        },
      ),
  ),
  oneSingularMessage: defineQuery(
    Schema.Struct({ id: Schema.String, personId: Schema.String }),
    ({ args: { id, personId }, ctx }) =>
      withDirectMessageBody({ ctx, personId })(
        visibleDirectMessage(ctx)(
          builder.memberChatMessage.where(directMessagesWith(ctx, personId)).where("id", "=", id),
        ),
      ).one(),
  ),
  callMessage: defineQuery(
    Schema.Struct({ personId: Schema.String, callId: Schema.String }),
    ({ args: { personId, callId }, ctx }) =>
      withDirectMessageBody({ ctx, personId })(
        builder.memberChatMessage
          .where(directMessagesWith(ctx, personId))
          .where("callId", "=", callId)
          .orderBy("createdAt", "asc"),
      ).one(),
  ),
  messagesByIds: defineQuery(
    Schema.Struct({
      personId: Schema.String,
      messageIds: Schema.Array(Schema.String).pipe(Schema.maxItems(DM_MOVE_MESSAGES_MAX)),
    }),
    ({ args: { personId, messageIds }, ctx }) =>
      withDirectMessageBody({ ctx, personId })(
        visibleDirectMessage(ctx)(
          builder.memberChatMessage
            .where(directMessagesWith(ctx, personId))
            .where("id", "IN", [...messageIds]),
        ),
      ).orderBy("createdAt", "asc"),
  ),
  messageWithPeople: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    visibleDirectMessage(ctx)(builder.memberChatMessage.where("id", "=", id))
      .where(ownDirectMessage(ctx))
      .related("fromMember", (member) => member.related("user"))
      .related("toMember", (member) => member.related("user"))
      .one(),
  ),
  typersMembers: defineQuery(
    Schema.Struct({
      typers: Schema.Array(Schema.String),
    }),
    ({ args: { typers }, ctx }) =>
      builder.member
        .whereExists(
          "organization",
          (q) =>
            q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
          { scalar: true },
        )
        .where("id", "IN", typers)
        .related("user"),
  ),
  myPeople: defineQuery(Schema.Undefined, ({ ctx }) =>
    withPersonSignals(ctx)(
      builder.member
        .where("organizationId", "=", ctx.orgId)
        .where("id", "!=", ctx.memberId)
        .where("deactivated", "=", false)
        .whereExists("user", hasName),
    ).orderBy("createdAt", "desc"),
  ),
  everyonePage: defineQuery(EveryonePageArgs, ({ args: { search, limit, dir, start }, ctx }) =>
    paginate(everyoneElse(ctx, search), { limit, dir, start, orderBy: EVERYONE_ORDER }),
  ),
  everyoneRow: defineQuery(EveryoneRowArgs, ({ args: { search, id }, ctx }) =>
    everyoneElse(ctx, search).where("id", "=", id).one(),
  ),
  circleCoActivity: defineQuery(Schema.Struct({ since: Schema.Int }), ({ args: { since }, ctx }) =>
    builder.conversationMember
      .where("memberId", "!=", ctx.memberId)
      .where("lastMessageAt", ">=", since)
      .whereExists("team", (team) =>
        team
          .where("orgId", "=", ctx.orgId)
          .whereExists("teamMembers", (membership) =>
            isTeamMember(ctx)(membership).where("joinedAt", "IS NOT", null),
          ),
      )
      .whereExists("member", (member) => isActive(member).where("organizationId", "=", ctx.orgId))
      .orderBy("lastMessageAt", "desc")
      .limit(PEOPLE_CO_ACTIVITY_LIMIT),
  ),
  mentionedMeSince: defineQuery(Schema.Struct({ since: Schema.Int }), ({ args: { since }, ctx }) =>
    builder.activityItem
      .where("memberId", "=", ctx.memberId)
      .where("reason", "=", "mentioned")
      .where("reasonActorId", "IS NOT", null)
      .where("reasonAt", ">=", since)
      .orderBy("reasonAt", "desc")
      .limit(PEOPLE_MENTIONS_LIMIT),
  ),
  memberStatuses: defineQuery(Schema.Undefined, ({ ctx }) =>
    withMemberPresence(
      builder.member
        .where("organizationId", "=", ctx.orgId)
        .where("deactivated", "=", false)
        .whereExists(
          "organization",
          (q) =>
            q.where("id", "=", ctx.orgId).whereExists("members", isMember(ctx), { scalar: true }),
          { scalar: true },
        ),
    ),
  ),
  meMember: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.member
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true })
      .related("user")
      .related("actor")
      .related("presence")
      .one(),
  ),
  myCircleAgentModel: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.circleAgentMemberModel
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", isMember(ctx), { scalar: true })
      .one(),
  ),
  conversation: defineQuery(
    Schema.Struct({
      fromMemberId: Schema.String,
    }),
    ({ args: { fromMemberId }, ctx }) =>
      builder.memberChatConversation
        .where("toMemberId", "=", ctx.memberId)
        .where("fromMemberId", "=", fromMemberId)
        .one(),
  ),
  conversations: defineQuery(
    Schema.Struct({
      fromOthers: Schema.optional(Schema.Boolean),
    }),
    ({ args: { fromOthers }, ctx }) => {
      const baseQuery = builder.memberChatConversation
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"));

      if (fromOthers) {
        return baseQuery
          .where("toMemberId", "=", ctx.memberId)
          .whereExists("fromMember", isActive)
          .whereExists("toMember", isActiveMemberByUserId(ctx), { scalar: true });
      }

      return baseQuery.where(({ and, cmp, exists, or }) =>
        or(
          and(
            cmp("fromMemberId", "=", ctx.memberId),
            exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
            exists("toMember", isActive),
          ),
          and(
            cmp("toMemberId", "=", ctx.memberId),
            exists("fromMember", isActive),
            exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
          ),
        ),
      );
    },
  ),
};

export type PersonResult = QueryResultType<typeof personQueries.person>;
export type SharedCirclesResult = QueryResultType<typeof personQueries.sharedCircles>;
export type MessagesWithPersonResult = QueryResultType<typeof personQueries.messagesWithPerson>;
export type TypersMembersResult = QueryResultType<typeof personQueries.typersMembers>;
export type MyPeopleResult = QueryResultType<typeof personQueries.myPeople>;
export type CircleCoActivityResult = QueryResultType<typeof personQueries.circleCoActivity>;
export type MentionedMeSinceResult = QueryResultType<typeof personQueries.mentionedMeSince>;
export type MeMemberResult = QueryResultType<typeof personQueries.meMember>;
export type MemberStatusesResult = QueryResultType<typeof personQueries.memberStatuses>;
export type ConversationResult = QueryResultType<typeof personQueries.conversation>;
export type ConversationsResult = QueryResultType<typeof personQueries.conversations>;
