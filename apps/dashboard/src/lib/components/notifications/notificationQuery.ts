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
  ...pagination
}: NotificationPageQueryOptions) =>
  queries.notifications.paginated({
    ...pagination,
    isArchived: archived,
    isRead: !unread,
  });

export const getInitialNotificationPageQuery = () =>
  getNotificationPageQuery({
    archived: false,
    unread: false,
    dir: "backward",
    limit: NOTIFICATIONS_INITIAL_PAGE_SIZE,
    start: null,
  });
