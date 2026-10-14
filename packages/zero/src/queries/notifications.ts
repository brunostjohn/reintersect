import type { QueryResultType } from "@reintersect/database/zero";
import { NOTIFICATION_RELEVANCE_THRESHOLD } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { paginate, WithPagination } from "#helpers/index";

export const NOTIFICATIONS_TOUCHING_MY_WORK_LIMIT = 50;

export const notificationQueries = {
  badge: defineQuery(
    Schema.Struct({ isArchived: Schema.Boolean }),
    ({ args: { isArchived }, ctx }) => {
      const query = builder.notification
        .where("memberId", "=", ctx.memberId)
        .where("isArchived", "=", isArchived)
        .orderBy("createdAt", "desc")
        .limit(100);

      return isArchived ? query : query.where("isRead", "=", false).where("isSnoozed", "=", false);
    },
  ),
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
  touchingMyWork: defineQuery(
    Schema.Struct({ isArchived: Schema.optional(Schema.Boolean) }),
    ({ args: { isArchived }, ctx }) =>
      builder.notification
        .where("memberId", "=", ctx.memberId)
        .where("isRead", "=", false)
        .where("isArchived", "=", isArchived ?? false)
        .where("relevance", ">=", NOTIFICATION_RELEVANCE_THRESHOLD)
        .orderBy("createdAt", "desc")
        .limit(NOTIFICATIONS_TOUCHING_MY_WORK_LIMIT),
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
      const withoutTouchingMyWork = query.where(({ cmp, or }) =>
        or(
          cmp("relevance", "IS", null),
          cmp("relevance", "<", NOTIFICATION_RELEVANCE_THRESHOLD),
          cmp("isRead", "=", true),
        ),
      );

      return paginate(withoutTouchingMyWork, { limit, dir, start });
    },
  ),
};

export type NotificationsPaginatedResult = QueryResultType<typeof notificationQueries.paginated>;
