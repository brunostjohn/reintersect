import { defineQuery, type QueryResultType } from "@rocicorp/zero";
import { builder } from "@/zero";
import { type } from "arktype";

export const notifications = defineQuery(
  type({
    memberId: "string",
    isRead: "boolean?",
    isArchived: "boolean?",
  }),
  ({ args: { memberId, isRead, isArchived } }) => {
    if (isRead) {
      return builder.notification
        .where("memberId", "=", memberId)
        .where("isArchived", "=", isArchived ?? false)
        .orderBy("createdAt", "desc");
    }

    return builder.notification
      .where("memberId", "=", memberId)
      .where("isRead", "=", isRead ?? false)
      .where("isArchived", "=", isArchived ?? false)
      .orderBy("createdAt", "desc");
  },
);

export type NotificationsResult = QueryResultType<typeof notifications>;
