import { NOTIFICATION_RELEVANCE_THRESHOLD } from "@reintersect/effect/schema";
import { Array, Record } from "effect";

export interface NotificationFilterState {
  id: string;
  isRead: boolean;
  isArchived: boolean;
  touchesWork: boolean;
}

export interface NotificationFilterParams {
  archived: boolean;
  unread: boolean;
}

export const notificationTouchesWork = (relevance: number | null | undefined) =>
  typeof relevance === "number" && relevance >= NOTIFICATION_RELEVANCE_THRESHOLD;

export const notificationLeadsTheInbox = (notification: NotificationFilterState) =>
  notification.touchesWork && !notification.isRead;

export const notificationMatchesFilters = (
  notification: NotificationFilterState,
  filters: NotificationFilterParams,
) => {
  if (notification.isArchived !== filters.archived) return false;

  return !(filters.unread && notification.isRead);
};

export interface NotificationDayGroup<TRow> {
  day: number;
  rows: TRow[];
}

type NeighbourDay = number | null | undefined;

export const notificationDayStart = (createdAt: number) => new Date(createdAt).setHours(0, 0, 0, 0);

export const groupNotificationsByDay = <TRow>(
  notifications: readonly TRow[],
  dayOf: (notification: TRow) => number,
) =>
  Record.toEntries(Array.groupBy(notifications, (notification) => String(dayOf(notification)))).map(
    ([day, rows]) => ({ day: Number(day), rows }),
  );

export const leadingDaysAbove = <TRow>(
  groups: readonly NotificationDayGroup<TRow>[],
  day: number,
  previousDay: NeighbourDay,
) => {
  if (previousDay === null) return [];

  return groups.filter(
    (group) => group.day > day && (previousDay === undefined || group.day < previousDay),
  );
};

export const leadingDayAt = <TRow>(
  groups: readonly NotificationDayGroup<TRow>[],
  day: number,
  previousDay: NeighbourDay,
) => {
  if (previousDay === null || previousDay === day) return undefined;

  return groups.find((group) => group.day === day);
};

export const leadingDaysBelow = <TRow>(
  groups: readonly NotificationDayGroup<TRow>[],
  day: number,
  nextDay: NeighbourDay,
) => {
  if (nextDay !== undefined) return [];

  return groups.filter((group) => group.day < day);
};
