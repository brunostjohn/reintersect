import type { Notification as ReintersectNotification } from "@reintersect/effect/schema";

export interface BrowserNotificationData {
  id?: unknown;
  redirectUrl?: unknown;
}

export interface BrowserNotificationDismissal {
  idx?: readonly string[];
}

export interface BrowserNotificationMatchTarget {
  data?: BrowserNotificationData;
  tag: string;
}

export const isEphemeralNotificationData = (data: unknown) =>
  typeof data === "object" && data !== null && "ephemeral" in data && data.ephemeral === true;

export const toBrowserNotificationArgs = (notification: ReintersectNotification) => {
  const isEphemeral = isEphemeralNotificationData(notification.data);
  const options: NotificationOptions = {
    body: notification.body,
    data: {
      id: notification.id,
      redirectUrl: notification.redirectUrl,
      ...(isEphemeral ? { ephemeral: true } : {}),
    },
    icon: notification.avatar ?? undefined,
    tag: notification.id,
  };

  return [notification.subject ?? "", options] as const;
};

export const shouldCloseBrowserNotification = (
  notification: BrowserNotificationMatchTarget,
  dismissal: BrowserNotificationDismissal,
) => {
  const id = typeof notification.data?.id === "string" ? notification.data.id : undefined;

  return (
    dismissal.idx?.some((candidate) => candidate === id || candidate === notification.tag) ?? false
  );
};

const getBrowserNotifications = async () => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return [];

  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!registration) return [];

  return registration.getNotifications().catch(() => []);
};

export const getBrowserNotificationIds = async () => {
  const notifications = await getBrowserNotifications();

  return Array.from(
    new Set(
      notifications.flatMap((notification) => {
        const id =
          typeof notification.data?.id === "string" ? notification.data.id : notification.tag;

        return id ? [id] : [];
      }),
    ),
  );
};

export const closeBrowserNotificationsByIds = async (ids: readonly string[]) => {
  if (ids.length === 0) return;

  const notifications = await getBrowserNotifications();

  for (const notification of notifications) {
    if (shouldCloseBrowserNotification(notification, { idx: ids })) notification.close();
  }
};
