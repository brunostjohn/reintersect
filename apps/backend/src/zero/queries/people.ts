import { defineQuery, QueryResultType } from "@rocicorp/zero";
import { type } from "arktype";
import { builder } from "..";

export const personQueries = {
  person: defineQuery(
    type({
      orgId: "string",
      memberId: "string",
    }),
    ({ args: { orgId, memberId } }) =>
      builder.member
        .one()
        .where("organizationId", "=", orgId)
        .where("deactivated", "=", false)
        .where("id", "=", memberId)
        .whereExists("user", (q) =>
          q.where("firstName", "!=", "null").where("lastName", "!=", "null")
        )
        .related("user")
  ),
  messagesWithPerson: defineQuery(
    type({
      memberId: "string",
      personId: "string",
    }),
    ({ args: { memberId, personId } }) =>
      builder.memberChatMessage
        .where(({ or, and, cmp }) =>
          or(
            and(cmp("fromMemberId", "=", memberId), cmp("toMemberId", "=", personId)),
            and(cmp("fromMemberId", "=", personId), cmp("toMemberId", "=", memberId))
          )
        )
        .whereExists("fromMember", (q) =>
          q
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .whereExists("toMember", (q) =>
          q
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"))
        .related("reactions", (q) => q.related("member", (q) => q.related("user")))
        .orderBy("createdAt", "asc")
  ),
  typersMembers: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
      typers: "string[]",
    }),
    ({ args: { memberId, orgId, typers } }) =>
      builder.member
        .whereExists("organization", (q) =>
          q.where("id", "=", orgId).whereExists("members", (q) =>
            q
              .where("id", "=", memberId)
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
        )
        .where("id", "IN", typers)
        .related("user")
  ),
  myPeople: defineQuery(
    type({
      memberId: "string",
      orgId: "string",
    }),
    ({ args: { memberId, orgId } }) =>
      builder.member
        .where("organizationId", "=", orgId)
        .where("id", "!=", memberId)
        .where("deactivated", "=", false)
        .whereExists("user", (q) =>
          q.where("firstName", "!=", "null").where("lastName", "!=", "null")
        )
        .related("user")
        .related("fromConversations", (q) => q.where("toMemberId", "=", memberId))
        .related("fromChatMessages", (msgQ) =>
          msgQ.where("toMemberId", "=", memberId).orderBy("createdAt", "desc").limit(1).one()
        )
        .orderBy("createdAt", "desc")
  ),
  meMember: defineQuery(
    type({
      memberId: "string",
    }),
    ({ args: { memberId } }) =>
      builder.member
        .where("id", "=", memberId)
        .where("deactivated", "=", false)
        .whereExists("user", (q) =>
          q.where("firstName", "!=", "null").where("lastName", "!=", "null")
        )
        .related("user")
        .one()
  ),
  conversation: defineQuery(
    type({
      memberId: "string",
      fromMemberId: "string",
    }),
    ({ args: { memberId, fromMemberId } }) => {
      const query = builder.memberChatConversation
        .where("toMemberId", "=", memberId)
        .where("fromMemberId", "=", fromMemberId)
        .one();

      return query;
    }
  ),
  conversations: defineQuery(
    type({
      fromOthers: "boolean?",
    }),
    ({ args: { fromOthers }, ctx: { memberId } }) => {
      const baseQuery = builder.memberChatConversation
        .whereExists("fromMember", (q) =>
          q
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .whereExists("toMember", (q) =>
          q
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .related("fromMember", (q) => q.related("user"))
        .related("toMember", (q) => q.related("user"));

      if (fromOthers === true) {
        return baseQuery.where("toMemberId", "=", memberId);
      }

      return baseQuery.where(({ or, cmp }) =>
        or(cmp("fromMemberId", "=", memberId), cmp("toMemberId", "=", memberId))
      );
    }
  ),
};

export type PersonResult = QueryResultType<typeof personQueries.person>;
export type MessagesWithPersonResult = QueryResultType<typeof personQueries.messagesWithPerson>;
export type TypersMembersResult = QueryResultType<typeof personQueries.typersMembers>;
export type MyPeopleResult = QueryResultType<typeof personQueries.myPeople>;
export type MeMemberResult = QueryResultType<typeof personQueries.meMember>;
export type ConversationResult = QueryResultType<typeof personQueries.conversation>;
export type ConversationsResult = QueryResultType<typeof personQueries.conversations>;
