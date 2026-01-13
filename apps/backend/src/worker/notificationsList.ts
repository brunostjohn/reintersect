import { NewPostNotification, PostReplyNotification } from "@/worker/notifications";

export const notifications = [NewPostNotification, PostReplyNotification] as const;

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};
