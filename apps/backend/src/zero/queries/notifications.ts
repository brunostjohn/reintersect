import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { SessionContext, builder } from "..";

export const notifications = syncedQueryWithContext(
  "notifications",
  z.tuple([
    z.object({
      isRead: z.boolean().optional(),
      isArchived: z.boolean().optional(),
    }),
  ]),
  ({ memberId }: SessionContext, { isRead, isArchived }) => {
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
