import { syncedQueryWithContext } from "@rocicorp/zero";
import { builder, SessionContext, SyncedQueryOutput } from "..";
import { z } from "zod";

export const messagesWithPerson = syncedQueryWithContext(
  "messagesWithPerson",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, personId) => {
    return builder.memberChatMessage
      .where("fromMemberId", "=", memberId)
      .where("toMemberId", "=", personId)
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
      .orderBy("createdAt", "desc");
  }
);

export type MessagesWithPersonResult = SyncedQueryOutput<typeof messagesWithPerson>;
