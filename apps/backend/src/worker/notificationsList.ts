import {
  NewPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
} from "@/worker/notifications";

export const notifications = [
  NewPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
] as const;

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};
export type AllNotificationPayloadTypes = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"]["fields"];
}[NotificationIds];
