import { queries } from "@reintersect/zero";

export const NOTIFICATIONS_INITIAL_PAGE_SIZE = 100;

type PaginatedNotificationArgs = Parameters<typeof queries.notifications.paginated>[0];

type NotificationPageQueryOptions = Omit<PaginatedNotificationArgs, "isArchived" | "isRead"> & {
  archived: boolean;
  unread: boolean;
};

export const getNotificationPageQuery = ({
  archived,
  unread,
  limit,
  start,
  dir,
}: NotificationPageQueryOptions) =>
  queries.notifications.paginated({
    isArchived: archived,
    isRead: !unread,
    dir,
    limit,
    start,
  });

export const getInitialNotificationPageQuery = () =>
  getNotificationPageQuery({
    archived: false,
    unread: false,
    dir: "backward",
    limit: NOTIFICATIONS_INITIAL_PAGE_SIZE + 1,
    start: null,
  });
