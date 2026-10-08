import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type Notification = NonNullable<QueryResultType<typeof queries.notifications.byId>>;

export type NotificationFilter = "none" | "unread" | "archived";

export type ActiveNotificationFilter = Exclude<NotificationFilter, "none">;

export interface NotificationCounts {
  unread: number;
  archived: number;
}

export interface NotificationActions {
  open: (notification: Notification) => void;
  setRead: (notification: Notification, isRead: boolean) => void;
  setArchived: (notification: Notification, isArchived: boolean) => void;
}

export interface InboxRowTime {
  label: string;
  spoken: string;
}

export interface InboxDayEntry {
  kind: "day";
  key: string;
  label: string;
  first: boolean;
}

export interface InboxRowEntry {
  kind: "row";
  key: string;
  notification: Notification;
}

export type InboxEntry = InboxDayEntry | InboxRowEntry;
