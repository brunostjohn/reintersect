import type { ExpressionBuilder, LiveSchema, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccess,
  hasName,
  isActive,
  isActiveMemberByUserId,
  isMember,
  isTeamMember,
  isUser,
  paginate,
  type SessionCtx,
  WithPagination,
} from "#helpers/index";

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

export const personQueries = {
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
        .related("user"),
  ),
  messagesWithPerson: defineQuery(
    Schema.Struct({
      personId: Schema.String,
    }),
    ({ args: { personId }, ctx }) =>
      builder.memberChatMessage
        .where(directMessagesWith(ctx, personId))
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
        builder.memberChatMessage
          .where(({ or, and, exists }) =>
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
          )
          .related("fromMember", (q) => q.related("user"))
          .related("toMember", (q) => q.related("user"))
          .related("reactions", (q) =>
            q.orderBy("createdAt", "asc").related("member", (q) => q.related("user")),
          ),
        { limit, dir, start },
      ),
  ),
  messageCursorsPaginated: defineQuery(
    Schema.Struct({ personId: Schema.String }).pipe(WithPagination()),
    ({ args: { personId, dir, start, limit }, ctx }) =>
      paginate(builder.memberChatMessage.where(directMessagesWith(ctx, personId)), {
        limit,
        dir,
        start,
      }),
  ),
  oneSingularMessage: defineQuery(
    Schema.Struct({ id: Schema.String, personId: Schema.String }),
    ({ args: { id, personId }, ctx }) =>
      builder.memberChatMessage
        .where(directMessagesWith(ctx, personId))
        .where("id", "=", id)
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"))
        .related("reactions", (q) =>
          q.orderBy("createdAt", "asc").related("member", (q) => q.related("user")),
        )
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
    builder.member
      .where("organizationId", "=", ctx.orgId)
      .where("id", "!=", ctx.memberId)
      .where("deactivated", "=", false)
      .whereExists("user", hasName)
      .related("user")
      .related("fromConversations", (q) =>
        q
          .where("toMemberId", "=", ctx.memberId)
          .whereExists("toMember", (member) => isActive(member.where("id", "=", ctx.memberId)), {
            scalar: true,
          }),
      )
      .related("fromChatMessages", (msgQ) =>
        msgQ.where("toMemberId", "=", ctx.memberId).orderBy("createdAt", "desc").limit(1).one(),
      )
      .orderBy("createdAt", "desc"),
  ),
  meMember: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.member
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true })
      .related("user")
      .related("actor")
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
export type MeMemberResult = QueryResultType<typeof personQueries.meMember>;
export type ConversationResult = QueryResultType<typeof personQueries.conversation>;
export type ConversationsResult = QueryResultType<typeof personQueries.conversations>;
