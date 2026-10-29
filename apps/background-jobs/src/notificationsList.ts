/** biome-ignore-all lint/correctness/noUnusedImports: stupid dts errors */

import type { Cause } from "effect/Cause";
import { Channel, Effect, Sink, Stream } from "effect";
import { NodeInspectSymbol } from "effect/Inspectable";
import { AgentChangesReadyNotification } from "#notifications/agentChangesReady";
import { AgentToolApprovalNotification } from "#notifications/agentToolApproval";
import { AppPublishRequestedNotification } from "#notifications/appPublishRequested";
import { CallMissedNotification } from "#notifications/callMissed";
import { CallMovedNotification } from "#notifications/callMoved";
import { CallNudgeNotification } from "#notifications/callNudge";
import { CallRecapSendNotification } from "#notifications/callRecapSend";
import { CallRingingNotification } from "#notifications/callRinging";
import { ConversationAgreedNotification } from "#notifications/circleChat/agreed";
import { ChatInlineReplyNotification } from "#notifications/circleChat/inlineReply";
import { ConversationLoopChangesNotification } from "#notifications/circleChat/loopChanges";
import { ConversationWaitingOnYouNotification } from "#notifications/circleChat/waitingOnYou";
import { ConnectCallStartedNotification } from "#notifications/connectCallStarted";
import { ConnectCallSummaryReadyNotification } from "#notifications/connectCallSummaryReady";
import { ConnectConversionReminderNotification } from "#notifications/connectConversionReminder";
import { ConversationMovedFromDmNotification } from "#notifications/conversationMovedFromDm";
import { DmAgentRepliedNotification } from "#notifications/dmAgentReplied";
import { ExternalPromiseOverdueNotification } from "#notifications/externalPromiseOverdue";
import { FollowUpDueNotification } from "#notifications/followUpDue";
import {
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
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
import { IntegrationBlockNotifyNotification } from "#notifications/integrationBlockNotify";
import { MeetingVoicesUnlabeledNotification } from "#notifications/meetingVoicesUnlabeled";
import { MoveRequestedNotification } from "#notifications/moveRequested";
import { PromiseDueNotification } from "#notifications/promiseDue";
import { StoryAgentUpdatedYourTextNotification } from "#notifications/storyAgentUpdatedYourText";
import { StoryMentionNotification } from "#notifications/storyMention";
import {
  StoryThreadEmptyNotification,
  StoryThreadFailedNotification,
  StoryThreadReadyNotification,
} from "#notifications/storyThread";
import { WorkspaceIntegrationNeedsReconnectNotification } from "#notifications/workspaceIntegrationNeedsReconnect";
import { WorkspaceModelAccountLapsedNotification } from "#notifications/workspaceModelAccountLapsed";

export const notifications = [
  AddedToCircleNotification,
  AgentConversationInitiatedNotification,
  AgentConversationSharedNotification,
  AgentNeedsAttentionNotification,
  AgentTaskOutcomeNotification,
  AppPublishRequestedNotification,
  CallMissedNotification,
  CallMovedNotification,
  CallNudgeNotification,
  CallRecapSendNotification,
  CallReminderNotification,
  CallRingingNotification,
  CallScheduledNotification,
  CallStartedNotification,
  CallSummaryReadyNotification,
  ConnectCallStartedNotification,
  ConnectCallSummaryReadyNotification,
  ConnectConversionReminderNotification,
  CounterpartPromiseOverdueNotification,
  AppStreamActivityNotification,
  IntegrationBlockNotifyNotification,
  NewDirectMessageNotification,
  NewPostNotification,
  PersonMentionedInPostNotification,
  PersonMentionedInCommentNotification,
  PostActivityNotification,
  PostDecidedNotification,
  PollClosedNotification,
  WorkspaceIntegrationNeedsReconnectNotification,
  ChatInlineReplyNotification,
  ConversationWaitingOnYouNotification,
  ConversationLoopChangesNotification,
  AgentToolApprovalNotification,
  AgentChangesReadyNotification,
  ConversationAgreedNotification,
  PromiseDueNotification,
  MoveRequestedNotification,
  FollowUpDueNotification,
  DmAgentRepliedNotification,
  ConversationMovedFromDmNotification,
  WorkspaceModelAccountLapsedNotification,
  MeetingVoicesUnlabeledNotification,
  ExternalPromiseOverdueNotification,
  StoryMentionNotification,
  StoryAgentUpdatedYourTextNotification,
  StoryThreadReadyNotification,
  StoryThreadEmptyNotification,
  StoryThreadFailedNotification,
] as const;

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};
export type AllNotificationPayloadTypes = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"]["fields"];
}[NotificationIds];
