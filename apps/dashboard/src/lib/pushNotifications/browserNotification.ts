import type { NotificationDelivery } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

export const BrowserNotificationDataSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  organizationId: Schema.optional(Schema.String),
  redirectUrl: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  ephemeral: Schema.optional(Schema.Boolean),
});

export type BrowserNotificationData = Schema.Schema.Type<typeof BrowserNotificationDataSchema>;

export interface BrowserNotificationDismissal {
  idx?: readonly string[];
}

export interface BrowserNotificationMatchTarget {
  data?: unknown;
  tag: string;
}

export const decodeBrowserNotificationData = (data: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(BrowserNotificationDataSchema)(data));

export const isEphemeralNotificationData = (data: unknown) =>
  typeof data === "object" && data !== null && "ephemeral" in data && data.ephemeral === true;

export const toBrowserNotificationArgs = (delivery: NotificationDelivery) => {
  const isEphemeral = isEphemeralNotificationData(delivery.data);
  const options: NotificationOptions = {
    body: delivery.body,
    data: {
      id: delivery.id,
      organizationId: delivery.organizationId,
      redirectUrl: delivery.redirectUrl,
      ...(isEphemeral ? { ephemeral: true } : {}),
    },
    icon: delivery.avatar ?? undefined,
    tag: delivery.id,
  };

  return [delivery.subject ?? "", options] as const;
};

export const shouldCloseBrowserNotification = (
  notification: BrowserNotificationMatchTarget,
  dismissal: BrowserNotificationDismissal,
) => {
  const id = decodeBrowserNotificationData(notification.data)?.id;

  return (
    dismissal.idx?.some((candidate) => candidate === id || candidate === notification.tag) ?? false
  );
};

const getBrowserNotifications = async () => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return [];

  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!registration) return [];
  if (typeof registration.getNotifications !== "function") return [];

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
