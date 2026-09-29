/** biome-ignore-all lint/correctness/noUnusedImports: stupid dts errors */

import type { Cause } from "effect/Cause";
import { Channel, Effect, Sink, Stream } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";
import {
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  AppStreamActivityNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInPostNotification,
  PollClosedNotification,
  PostActivityNotification,
  PostDecidedNotification,
} from "#notifications/index";

export const notifications = [
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  AppStreamActivityNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInPostNotification,
  PersonMentionedInCommentNotification,
  PostActivityNotification,
  PostDecidedNotification,
  PollClosedNotification,
] as const;

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};
export type AllNotificationPayloadTypes = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"]["fields"];
}[NotificationIds];
