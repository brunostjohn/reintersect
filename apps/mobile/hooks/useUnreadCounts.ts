import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";

const CircleNotificationData = Schema.Struct({
  tags: Schema.optional(Schema.Array(Schema.String)),
  circleId: Schema.optional(Schema.String),
});

const decodeCircleNotificationData = Schema.decodeUnknownOption(CircleNotificationData);

export const useUnreadCounts = () => {
  const [notifications] = useQuery(
    queries.notifications.list({ isArchived: false, isRead: false }),
  );

  const active = (notifications ?? []).filter((notification) => !notification.isSnoozed);

  const circleCounts = active.reduce<Record<string, number>>((counts, { data }) => {
    const parsed = decodeCircleNotificationData(data);
    if (Option.isNone(parsed)) return counts;

    const { circleId, tags } = parsed.value;
    if (!(circleId && tags?.includes("circles"))) return counts;

    counts[circleId] = (counts[circleId] ?? 0) + 1;
    return counts;
  }, {});

  return { circleCounts, total: active.length };
};
