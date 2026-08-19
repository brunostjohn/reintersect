export interface NotificationFilterState {
  id: string;
  isRead: boolean;
  isArchived: boolean;
}

export interface NotificationFilterParams {
  archived: boolean;
  unread: boolean;
}

export const notificationMatchesFilters = (
  notification: NotificationFilterState,
  filters: NotificationFilterParams,
) => {
  if (notification.isArchived !== filters.archived) return false;

  return !(filters.unread && notification.isRead);
};
