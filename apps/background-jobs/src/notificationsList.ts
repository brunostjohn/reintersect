/** biome-ignore-all lint/correctness/noUnusedImports: stupid dts errors */

import type { Cause } from "effect/Cause";
import { Channel, Effect, Sink, Stream } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";
import { CallMovedNotification } from "#notifications/callMoved";
import { CallNudgeNotification } from "#notifications/callNudge";
import { CallRecapSendNotification } from "#notifications/callRecapSend";
import { ConnectCallStartedNotification } from "#notifications/connectCallStarted";
import { ConnectCallSummaryReadyNotification } from "#notifications/connectCallSummaryReady";
import { ConnectConversionReminderNotification } from "#notifications/connectConversionReminder";
import {
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  AppStreamActivityNotification,
  CallReminderNotification,
  CallScheduledNotification,
  CallStartedNotification,
  CallSummaryReadyNotification,
  CounterpartPromiseOverdueNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInCommentNotification,
  PersonMentionedInPostNotification,
  PollClosedNotification,
  PostActivityNotification,
  PostDecidedNotification,
} from "#notifications/index";
import { WorkspaceIntegrationNeedsReconnectNotification } from "#notifications/workspaceIntegrationNeedsReconnect";

export const notifications = [
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentNeedsAttentionSharedNotification,
  AgentTaskOutcomeNotification,
  CallMovedNotification,
  CallNudgeNotification,
  CallRecapSendNotification,
  CallReminderNotification,
  CallScheduledNotification,
  CallStartedNotification,
  CallSummaryReadyNotification,
  ConnectCallStartedNotification,
  ConnectCallSummaryReadyNotification,
  ConnectConversionReminderNotification,
  CounterpartPromiseOverdueNotification,
  AppStreamActivityNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInPostNotification,
  PersonMentionedInCommentNotification,
  PostActivityNotification,
  PostDecidedNotification,
  PollClosedNotification,
  WorkspaceIntegrationNeedsReconnectNotification,
] as const;

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};
export type AllNotificationPayloadTypes = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"]["fields"];
}[NotificationIds];
