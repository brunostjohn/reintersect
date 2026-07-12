/** biome-ignore-all lint/correctness/noUnusedImports: stupid dts errors */

import { Channel, Effect, Sink, Stream } from "effect";
import { Cause } from "effect/Cause";
import { NodeInspectSymbol } from "effect/Inspectable";
import {
  AddedToCircleNotification,
  NewPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInMessageNotification,
  PersonMentionedInPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
} from "@/notifications";

export const notifications = [
  AddedToCircleNotification,
  NewPostNotification,
  PersonMentionedInPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInMessageNotification,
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
