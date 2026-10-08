import type { InboxEntry, Notification } from "@/components/notifications/types";
import { Array, Order, pipe } from "effect";
import { inboxDayLabel, startOfDay } from "@/components/notifications/inboxTime";

interface InboxRow {
  notification: Notification;
  leading: boolean;
}

export interface BuildInboxEntriesOptions {
  leading: readonly Notification[];
  rows: readonly Notification[];
  exhausted: boolean;
  now: number;
}

const newestDayFirst = Order.mapInput(Order.reverse(Order.number), ({ notification }: InboxRow) =>
  startOfDay(notification.createdAt),
);
const leadingFirst = Order.mapInput(
  Order.reverse(Order.boolean),
  ({ leading }: InboxRow) => leading,
);
const newestFirst = Order.mapInput(
  Order.reverse(Order.number),
  ({ notification }: InboxRow) => notification.createdAt,
);

const loadedLeading = ({ leading, rows, exhausted }: BuildInboxEntriesOptions) => {
  const oldest = rows.at(-1);
  if (exhausted || oldest === undefined) return leading;

  const oldestDay = startOfDay(oldest.createdAt);
  return leading.filter(({ createdAt }) => startOfDay(createdAt) >= oldestDay);
};

const sameDay = (a: InboxRow | undefined, b: InboxRow) =>
  a !== undefined && startOfDay(a.notification.createdAt) === startOfDay(b.notification.createdAt);

export const buildInboxEntries = (options: BuildInboxEntriesOptions) => {
  const sorted = pipe(
    [
      ...loadedLeading(options).map((notification) => ({ leading: true, notification })),
      ...options.rows.map((notification) => ({ leading: false, notification })),
    ],
    Array.sortBy(newestDayFirst, leadingFirst, newestFirst),
  );

  return sorted.flatMap((row, index): InboxEntry[] => {
    const entry: InboxEntry = {
      key: row.notification.id,
      kind: "row",
      notification: row.notification,
    };

    if (sameDay(sorted[index - 1], row)) return [entry];

    return [
      {
        first: index === 0,
        key: `day-${startOfDay(row.notification.createdAt)}`,
        kind: "day",
        label: inboxDayLabel(row.notification.createdAt, options.now),
      },
      entry,
    ];
  });
};
