import type {
  ActivityReason,
  ActivityRequestMode,
  ActivityStreamKind,
  ActivitySubjectKind,
  ActivitySubjectRef,
  ActivityTier,
  ActivityVerb,
} from "./activity";
import { Array, Schema } from "effect";
import {
  ActivityReasonSchema,
  ActivityRequestModeSchema,
  ActivityStreamKindSchema,
  ActivityTierSchema,
  ActivityVerbSchema,
} from "./activity";
import { HomeBriefAgentKindSchema } from "./activityBriefSources";

export const ACTIVITY_SIGNAL_KINDS = [
  "new-post-activity",
  "app-stream-activity",
  "chat-inline-reply",
  "person-mentioned-in-comment",
  "new-direct-message",
  "dm-agent-replied",
  "new-circle-post",
  "poll-closed",
  "post-decided",
  "conversation-moved-from-dm",
  "conversation-loop-changes",
  "person-mentioned-in-post",
  "conversation-waiting-on-you",
  "conversation-agreed",
  "integration-block-notify",
  "follow-up-due",
  "promise-due",
  "counterpart-promise-overdue",
  "external-promise-overdue",
  "move-requested",
  "call-scheduled",
  "call-moved",
  "call-summary-ready",
  "connect-call-summary-ready",
  "meeting-voices-unlabeled",
  "call-missed",
  "call-ringing",
  "call-started",
  "call-reminder",
  "call-nudge",
  "call-recap-send",
  "connect-call-started",
  "agent-conversation-initiated",
  "agent-conversation-shared",
  "agent-needs-attention",
  "agent-tool-approval",
  "agent-task-outcome",
  "agent-changes-ready",
  "workspace-integration-needs-reconnect",
  "added-to-circle",
  "connect-conversion-reminder",
  "app-publish-requested",
  "workspace-model-account-lapsed",
  "story-mention",
  "story-agent-updated-your-text",
  "story-thread-ready",
  "story-thread-empty",
  "story-thread-failed",
] as const;

export const ActivitySignalKindSchema = Schema.Literal(...ACTIVITY_SIGNAL_KINDS);

export type ActivitySignalKind = typeof ActivitySignalKindSchema.Type;

const DM_KEY_TIME_WIDTH = 15;

export const dmStreamKey = (createdAt: number, messageId: string) =>
  `${String(createdAt).padStart(DM_KEY_TIME_WIDTH, "0")}:${messageId}`;

export const ActivityStreamPositionSchema = Schema.Struct({
  streamKind: ActivityStreamKindSchema,
  streamId: Schema.String,
  key: Schema.NonEmptyString,
});

export type ActivityStreamPosition = typeof ActivityStreamPositionSchema.Type;

export const ActivityRequestSchema = Schema.Struct({
  identity: Schema.NonEmptyString,
  mode: ActivityRequestModeSchema,
});

export type ActivityRequest = typeof ActivityRequestSchema.Type;

const placementFields = {
  memberId: Schema.String,
  reason: ActivityReasonSchema,
  tier: ActivityTierSchema,
  verb: Schema.NullOr(ActivityVerbSchema),
  target: Schema.NullOr(Schema.String),
};

const requestOf = (mode: ActivityRequestMode) =>
  Schema.NullOr(Schema.Struct({ identity: Schema.NonEmptyString, mode: Schema.Literal(mode) }));

export const ActivitySubjectContextSchema = Schema.Struct({
  circleId: Schema.NullOr(Schema.String),
  cardId: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
  titleByMachine: Schema.Boolean,
  agentKind: Schema.NullOr(HomeBriefAgentKindSchema),
});

export type ActivitySubjectContext = typeof ActivitySubjectContextSchema.Type;

const signalFields = {
  organizationId: Schema.String,
  context: ActivitySubjectContextSchema,
  occurrenceKey: Schema.NonEmptyString,
  actorId: Schema.NullOr(Schema.String),
  occurredAt: Schema.Number,
  watchingMemberIds: Schema.Array(Schema.String),
};

const subjectOf = <const Kinds extends ReadonlyArray<ActivitySubjectKind>>(...kinds: Kinds) =>
  Schema.Struct({ kind: Schema.Literal(...kinds), id: Schema.String });

const positionOf = <const Kinds extends ReadonlyArray<ActivityStreamKind>>(...kinds: Kinds) =>
  Schema.Struct({
    streamKind: Schema.Literal(...kinds),
    streamId: Schema.String,
    key: Schema.NonEmptyString,
  });

const streamSnapshotFields = {
  readThroughKey: Schema.NullOr(Schema.String),
  repliedThroughKey: Schema.NullOr(Schema.String),
};

const streamAudience = Schema.Struct({
  ...placementFields,
  ...streamSnapshotFields,
});

const streamRequestAudience = Schema.Struct({
  ...placementFields,
  ...streamSnapshotFields,
  request: requestOf("conversational"),
});

const discreteAudience = Schema.Struct({
  ...placementFields,
  readAt: Schema.NullOr(Schema.Number),
});

const discreteRequestAudience = (mode: ActivityRequestMode) =>
  Schema.Struct({
    ...placementFields,
    readAt: Schema.NullOr(Schema.Number),
    repliedAt: Schema.NullOr(Schema.Number),
    request: requestOf(mode),
  });

export const ConversationProgressSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("new-post-activity"),
  subject: subjectOf("conversation"),
  position: positionOf("conversation"),
  audience: Schema.Array(streamAudience),
});

export const AppStreamProgressSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("app-stream-activity"),
  subject: subjectOf("appStream"),
  position: positionOf("appStream"),
  audience: Schema.Array(streamAudience),
});

export const ConversationReplySignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("chat-inline-reply", "person-mentioned-in-comment"),
  subject: subjectOf("conversation"),
  position: positionOf("conversation"),
  audience: Schema.Array(streamRequestAudience),
});

export const ChatMessageReplySignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("chat-inline-reply", "person-mentioned-in-comment"),
  subject: subjectOf("chatMessage"),
  position: positionOf("circleChat"),
  audience: Schema.Array(streamRequestAudience),
});

export const DirectMessageSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("new-direct-message", "dm-agent-replied"),
  subject: subjectOf("dm"),
  position: positionOf("dm"),
  audience: Schema.Array(streamRequestAudience),
});

export const ConversationNoticeSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal(
    "new-circle-post",
    "poll-closed",
    "post-decided",
    "conversation-moved-from-dm",
    "conversation-loop-changes",
  ),
  subject: subjectOf("conversation"),
  audience: Schema.Array(discreteAudience),
});

export const ConversationAskSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("person-mentioned-in-post", "conversation-waiting-on-you"),
  subject: subjectOf("conversation", "dm"),
  audience: Schema.Array(discreteRequestAudience("conversational")),
});

export const ConversationAgreedSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("conversation-agreed"),
  subject: subjectOf("conversation"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const IntegrationBlockSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("integration-block-notify"),
  subject: subjectOf("dm", "conversation", "chatMessage"),
  audience: Schema.Array(discreteAudience),
});

export const FollowUpSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("follow-up-due"),
  subject: subjectOf("dm", "conversation", "chatMessage"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const PromiseSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("promise-due", "counterpart-promise-overdue"),
  subject: subjectOf("promise"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const ExternalPromiseSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("external-promise-overdue"),
  subject: subjectOf("call", "conversation"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const MoveRequestSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("move-requested"),
  subject: subjectOf("moveRequest"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const CallNoticeSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal(
    "call-scheduled",
    "call-moved",
    "call-summary-ready",
    "connect-call-summary-ready",
    "meeting-voices-unlabeled",
  ),
  subject: subjectOf("call", "dm"),
  audience: Schema.Array(discreteAudience),
});

export const CallMissedSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("call-missed"),
  subject: subjectOf("dm"),
  audience: Schema.Array(discreteRequestAudience("conversational")),
});

export const CallJoinSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal(
    "call-ringing",
    "call-started",
    "call-reminder",
    "call-nudge",
    "call-recap-send",
    "connect-call-started",
  ),
  subject: subjectOf("call", "dm"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const AgentNoticeSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("agent-conversation-initiated", "agent-conversation-shared"),
  subject: subjectOf("agentChat"),
  audience: Schema.Array(discreteAudience),
});

export const AgentRequestSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal(
    "agent-needs-attention",
    "agent-tool-approval",
    "agent-task-outcome",
    "agent-changes-ready",
  ),
  subject: subjectOf("agentChat"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const IntegrationReconnectSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("workspace-integration-needs-reconnect"),
  subject: subjectOf("integration"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const CircleNoticeSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("added-to-circle", "connect-conversion-reminder"),
  subject: subjectOf("circle"),
  audience: Schema.Array(discreteAudience),
});

export const AppPublishSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("app-publish-requested"),
  subject: subjectOf("appPublishRequest"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const ModelAccountLapsedSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("workspace-model-account-lapsed"),
  subject: subjectOf("modelAccount"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const StoryMentionSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal("story-mention"),
  subject: subjectOf("story"),
  audience: Schema.Array(discreteRequestAudience("exact")),
});

export const StoryNoticeSignalSchema = Schema.Struct({
  ...signalFields,
  kind: Schema.Literal(
    "story-agent-updated-your-text",
    "story-thread-ready",
    "story-thread-empty",
    "story-thread-failed",
  ),
  subject: subjectOf("story"),
  audience: Schema.Array(discreteAudience),
});

export const ActivitySignalSchema = Schema.Union(
  ConversationProgressSignalSchema,
  AppStreamProgressSignalSchema,
  ConversationReplySignalSchema,
  ChatMessageReplySignalSchema,
  DirectMessageSignalSchema,
  ConversationNoticeSignalSchema,
  ConversationAskSignalSchema,
  ConversationAgreedSignalSchema,
  IntegrationBlockSignalSchema,
  FollowUpSignalSchema,
  PromiseSignalSchema,
  ExternalPromiseSignalSchema,
  MoveRequestSignalSchema,
  CallNoticeSignalSchema,
  CallMissedSignalSchema,
  CallJoinSignalSchema,
  AgentNoticeSignalSchema,
  AgentRequestSignalSchema,
  IntegrationReconnectSignalSchema,
  CircleNoticeSignalSchema,
  AppPublishSignalSchema,
  ModelAccountLapsedSignalSchema,
  StoryMentionSignalSchema,
  StoryNoticeSignalSchema,
);

export type ActivitySignal = typeof ActivitySignalSchema.Type;

export interface ActivityMemberSignal {
  readonly kind: ActivitySignalKind;
  readonly memberId: string;
  readonly subject: ActivitySubjectRef;
  readonly occurrenceKey: string;
  readonly position: ActivityStreamPosition | null;
  readonly actorId: string | null;
  readonly occurredAt: number;
  readonly readThroughKey: string | null;
  readonly repliedThroughKey: string | null;
  readonly readAt: number | null;
  readonly repliedAt: number | null;
  readonly watching: boolean;
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb | null;
  readonly target: string | null;
  readonly request: ActivityRequest | null;
}

export const memberSignalsOf = (signal: ActivitySignal) =>
  Array.map(
    signal.audience,
    (member): ActivityMemberSignal => ({
      kind: signal.kind,
      memberId: member.memberId,
      subject: signal.subject,
      occurrenceKey: signal.occurrenceKey,
      position: "position" in signal ? signal.position : null,
      actorId: signal.actorId,
      occurredAt: signal.occurredAt,
      readThroughKey: "readThroughKey" in member ? member.readThroughKey : null,
      repliedThroughKey: "repliedThroughKey" in member ? member.repliedThroughKey : null,
      readAt: "readAt" in member ? member.readAt : null,
      repliedAt: "repliedAt" in member ? member.repliedAt : null,
      watching: Array.contains(signal.watchingMemberIds, member.memberId),
      reason: member.reason,
      tier: member.tier,
      verb: member.verb,
      target: member.target,
      request: "request" in member ? member.request : null,
    }),
  );
