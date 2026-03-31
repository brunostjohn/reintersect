import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import { paginate, WithPagination } from "@/zero/helpers";

export const notificationQueries = {
  list: defineQuery(
    Schema.Struct({
      isRead: Schema.optional(Schema.Boolean),
      isArchived: Schema.optional(Schema.Boolean),
    }),
    ({ args: { isRead, isArchived }, ctx }) => {
      if (isRead) {
        return builder.notification
          .where("memberId", "=", ctx.memberId)
          .where("isArchived", "=", isArchived ?? false)
          .orderBy("createdAt", "desc");
      }

      return builder.notification
        .where("memberId", "=", ctx.memberId)
        .where("isRead", "=", isRead ?? false)
        .where("isArchived", "=", isArchived ?? false)
        .orderBy("createdAt", "desc");
    },
  ),
  byId: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.notification.where("id", "=", id).where("memberId", "=", ctx.memberId).one(),
  ),
  paginated: defineQuery(
    Schema.Struct({
      isRead: Schema.optional(Schema.Boolean),
      isArchived: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { isRead, isArchived, dir, start, limit }, ctx }) => {
      const query = isRead
        ? builder.notification
            .where("memberId", "=", ctx.memberId)
            .where("isArchived", "=", isArchived ?? false)
        : builder.notification
            .where("memberId", "=", ctx.memberId)
            .where("isRead", "=", isRead ?? false)
            .where("isArchived", "=", isArchived ?? false);

      return paginate(query, { limit, dir, start });
    },
  ),
};

export type NotificationsResult = QueryResultType<typeof notificationQueries.list>;
export type NotificationsPaginatedResult = QueryResultType<typeof notificationQueries.paginated>;
