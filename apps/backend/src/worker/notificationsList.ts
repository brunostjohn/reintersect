import {
  AddedToCircleNotification,
  NewPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
} from "@/worker/notifications";
import { Channel, Sink, Stream, Effect } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";

export const notifications = [
  AddedToCircleNotification,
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
