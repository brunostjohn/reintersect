import { Schema } from "effect";

export const ACTIVITY_SUBJECT_KINDS = [
  "conversation",
  "chatMessage",
  "dm",
  "agentChat",
  "call",
  "decision",
  "promise",
  "integration",
  "appStream",
  "moveRequest",
] as const;

export const ActivitySubjectKindSchema = Schema.Literal(...ACTIVITY_SUBJECT_KINDS);

export type ActivitySubjectKind = typeof ActivitySubjectKindSchema.Type;

export const ActivityTierSchema = Schema.Literal("needsYou", "worthKnowing");

export type ActivityTier = typeof ActivityTierSchema.Type;

export const ActivityItemStateSchema = Schema.Literal("new", "seen", "done", "snoozed");

export type ActivityItemState = typeof ActivityItemStateSchema.Type;

export const ACTIVITY_REASONS = [
  "waitingOnYou",
  "mentioned",
  "repliedToYou",
  "agreed",
  "decided",
  "decisionReview",
  "inConversation",
  "followingCircle",
  "agentNeedsInput",
  "agentFinished",
  "agentApproval",
  "agentQuestion",
  "agentChanges",
  "agentDone",
  "agentFailed",
  "agentStarted",
  "agentShared",
  "callSoon",
  "callLive",
  "callSummary",
  "callRecapToSend",
  "callScheduled",
  "callMoved",
  "callMissed",
  "direct",
  "appActivity",
  "appAssigned",
  "integrationLost",
  "promiseDue",
  "promiseOverdue",
  "promiseTheirs",
  "moveRequested",
  "followUp",
  "agentAnswered",
  "movedFromDm",
] as const;

export const ActivityReasonSchema = Schema.Literal(...ACTIVITY_REASONS);

export type ActivityReason = typeof ActivityReasonSchema.Type;

export const ActivityVerbSchema = Schema.Literal(
  "reply",
  "answer",
  "makeDecision",
  "readDecision",
  "join",
  "callBack",
  "review",
  "openSummary",
  "approve",
  "retry",
  "readRecap",
  "sendRecap",
  "reconnect",
  "markDone",
  "nudge",
  "openChat",
  "openApp",
);

export type ActivityVerb = typeof ActivityVerbSchema.Type;

export const ActivityActSchema = Schema.Literal(
  "reply",
  "approve",
  "decide",
  "join",
  "review",
  "retry",
  "reconnect",
  "markDone",
  "respond",
  "sendRecap",
  "open",
);

export type ActivityAct = typeof ActivityActSchema.Type;

export const ActivitySnoozePresetSchema = Schema.Literal(
  "laterToday",
  "tomorrow",
  "nextWeek",
  "untilReply",
);

export type ActivitySnoozePreset = typeof ActivitySnoozePresetSchema.Type;

export const ActivityDoneViaSchema = Schema.Literal("button", "keyboard");

export type ActivityDoneVia = typeof ActivityDoneViaSchema.Type;

export const ActivityReasonEntrySchema = Schema.Struct({
  reason: ActivityReasonSchema,
  tier: ActivityTierSchema,
  actorId: Schema.NullOr(Schema.String),
  at: Schema.Number,
  sourceKey: Schema.String,
  target: Schema.NullOr(Schema.String),
  verb: Schema.NullOr(ActivityVerbSchema),
});

export type ActivityReasonEntry = typeof ActivityReasonEntrySchema.Type;

export const ActivityReasonEntriesSchema = Schema.Array(ActivityReasonEntrySchema);

export const ACTIVITY_ITEM_MAX_REASONS = 8;

export const ACTIVITY_SNOOZE_MAX_MS = 30 * 24 * 60 * 60 * 1000;

export const NEEDS_YOU_COUNT_CAP = 100;

export const NEEDS_YOU_BADGE_CAP = 9;

export const ACTIVITY_URGENCY: Readonly<Partial<Record<ActivityReason, number>>> = {
  callLive: 2,
  callSoon: 1,
};

export const ACTIVITY_WAKE_ON_REPEAT: ReadonlyArray<ActivityReason> = ["mentioned", "repliedToYou"];

export const ACTIVITY_ACT_CLEARS: Readonly<Record<ActivityAct, ReadonlyArray<ActivityReason>>> = {
  reply: [
    "waitingOnYou",
    "mentioned",
    "repliedToYou",
    "direct",
    "agentQuestion",
    "agentNeedsInput",
    "callMissed",
    "followUp",
    "agentAnswered",
    "movedFromDm",
  ],
  approve: ["agentApproval"],
  decide: ["agreed", "decisionReview"],
  join: ["callSoon", "callLive", "callMissed"],
  review: ["agentChanges"],
  retry: ["agentFailed"],
  reconnect: ["integrationLost"],
  markDone: ["promiseDue", "promiseOverdue", "followUp"],
  respond: ["moveRequested"],
  sendRecap: ["callRecapToSend"],
  open: [
    "callMissed",
    "agentAnswered",
    "movedFromDm",
    "agentShared",
    "agentStarted",
    "agentFinished",
    "agentDone",
    "agentFailed",
    "agentChanges",
  ],
};

export const AGENT_CLIENT_TOOL_ACTS: ReadonlyArray<ActivityAct> = ["reply", "approve"];

export const AGENT_QUESTION_REASONS: ReadonlyArray<ActivityReason> = [
  "agentQuestion",
  "agentNeedsInput",
  "agentApproval",
];

export const activitySubjectKey = (kind: ActivitySubjectKind, id: string) => `${kind}:${id}`;

export const isNeedsYouVisible = (state: ActivityItemState) => state === "new" || state === "seen";
