import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { SessionContext, builder } from "..";
import { zeroType as type } from "./typeHelper";

export const notifications = syncedQueryWithContext(
  "notifications",
  type([
    {
      memberId: "string",
      isRead: "boolean?",
      isArchived: "boolean?",
    },
  ]),
  (_: SessionContext, { memberId, isRead, isArchived }) => {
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
  }
);

export type NotificationsResult = QueryResultType<typeof notifications>;
