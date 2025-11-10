import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const messagesWithPerson = syncedQueryWithContext(
  "messagesWithPerson",
  type([
    {
      memberId: "string",
      personId: "string",
    },
  ]),
  (_: SessionContext, { memberId, personId }) => {
    return builder.memberChatMessage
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
      .orderBy("createdAt", "asc");
  }
);

export type MessagesWithPersonResult = QueryResultType<typeof messagesWithPerson>;
