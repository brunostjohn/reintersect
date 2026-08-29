/** biome-ignore-all lint/correctness/noUnusedImports: stupid dts errors */

import type { Cause } from "effect/Cause";
import { Channel, Effect, Sink, Stream } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";
import {
  AddedToCircleNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInPostNotification,
  PostDecidedNotification,
  PostReplyNotification,
  PostSubReplyNotification,
} from "#notifications/index";

export const notifications = [
  AddedToCircleNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInPostNotification,
  PersonMentionedInCommentNotification,
  PostDecidedNotification,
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
