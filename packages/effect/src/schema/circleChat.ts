import { Schema } from "effect";

export const CIRCLE_CHAT_FLAG = "circle-chat";
export const CIRCLE_CHAT_STRUCTURING_FLAG = "circle-chat-structuring";
export const CIRCLE_CHAT_NOTIFICATIONS_FLAG = "circle-chat-notifications";
export const CIRCLE_CHAT_STRUCTURING_ULTRAFAST_FLAG = "circle-chat-structuring-ultrafast";

export const LOOP_PHASES = [
  "discussing",
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
  "quiet",
] as const;

export const ConversationPhaseSchema = Schema.Literal(...LOOP_PHASES);

export type ConversationPhase = typeof ConversationPhaseSchema.Type;

export const ENGAGED_PHASES: ReadonlyArray<ConversationPhase> = [
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
];

export const ConversationChangeSourceSchema = Schema.Literal("machine", "person");

export type ConversationChangeSource = typeof ConversationChangeSourceSchema.Type;

export const CONVERSATION_STATUS_CAUSES = [
  "person",
  "rules",
  "model",
  "run_started",
  "run_finished",
  "pull_request",
  "linear",
  "decision_published",
  "call_agreed",
  "quiet_sweep",
  "reopened",
  "doing_expired",
  "memo_agreed",
] as const;

export const ConversationStatusCauseSchema = Schema.Literal(...CONVERSATION_STATUS_CAUSES);

export type ConversationStatusCause = typeof ConversationStatusCauseSchema.Type;

export const StatusCardTaskSchema = Schema.Literal("status", "settled");

export type StatusCardTask = typeof StatusCardTaskSchema.Type;

export const CircleStatusStateSchema = Schema.Literal("proposed", "active", "dismissed", "removed");

export type CircleStatusState = typeof CircleStatusStateSchema.Type;

export const CIRCLE_STATUS_ICONS = [
  "circle-dot",
  "message-circle",
  "messages-square",
  "lightbulb",
  "search",
  "eye",
  "hourglass",
  "clock",
  "calendar-clock",
  "pause",
  "hand",
  "thumbs-up",
  "handshake",
  "scale",
  "circle-check",
  "shield-check",
  "flag",
  "target",
  "hammer",
  "wrench",
  "code",
  "git-branch",
  "git-pull-request",
  "git-merge",
  "flask-conical",
  "bug",
  "palette",
  "pen-line",
  "file-text",
  "list-checks",
  "clipboard-check",
  "package",
  "rocket",
  "send",
  "megaphone",
  "chart-line",
  "users",
  "ban",
  "triangle-alert",
  "archive",
] as const;

export const CircleStatusIconSchema = Schema.Literal(...CIRCLE_STATUS_ICONS);

export type CircleStatusIcon = typeof CircleStatusIconSchema.Type;

export const TeamKindSchema = Schema.Literal("chat", "posts");

export type TeamKind = typeof TeamKindSchema.Type;

export const MessageFilingSchema = Schema.Literal("pending", "machine", "explicit", "corrected");

export type MessageFiling = typeof MessageFilingSchema.Type;

export const CircleStreamEntryKindSchema = Schema.Literal("message", "conversation", "call");

export type CircleStreamEntryKind = typeof CircleStreamEntryKindSchema.Type;

export const ProactiveCaseSchema = Schema.Literal(
  "reopens",
  "same_topic",
  "answerable",
  "stuck",
  "who_knows",
  "triage",
  "call_recall",
  "follow_up",
  "overlap",
  "run_steer",
);

export type ProactiveCase = typeof ProactiveCaseSchema.Type;

export const ProactiveFeedbackSchema = Schema.Literal("helpful", "unhelpful");

export type ProactiveFeedback = typeof ProactiveFeedbackSchema.Type;

export const ChatNotificationModeSchema = Schema.Literal("everything", "conversations", "mentions");

export type ChatNotificationMode = typeof ChatNotificationModeSchema.Type;

export const ConversationCorrectionKindSchema = Schema.Literal(
  "move",
  "unfile",
  "merge",
  "unmerge",
  "split",
  "rename",
  "status_override",
  "dismiss_agreed",
  "confirm_agreed",
  "start_conversation",
  "delete_conversation",
  "remove_status",
);

export type ConversationCorrectionKind = typeof ConversationCorrectionKindSchema.Type;
