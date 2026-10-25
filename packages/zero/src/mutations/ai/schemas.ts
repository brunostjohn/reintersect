import {
  AgentClientToolNameSchema,
  ConversationTypeSchema,
  Cuid2Schema,
  ExecuteCallWindowSchema,
  ExecuteVoiceMemoWindowSchema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Schema, Struct } from "effect";

export const AddMessageReactionArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  messageId: Cuid2Schema,
  emoji: Schema.String,
  id: Cuid2Schema,
  createdAt: Schema.Int,
});

export const RemoveMessageReactionArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  messageId: Cuid2Schema,
  emoji: Schema.String,
});

export const RejectClientToolArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  messageId: Cuid2Schema,
  toolCallId: Schema.String,
  toolName: AgentClientToolNameSchema,
});

export const UpgradeTranscriptsArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
});

export const CopyConversationArgsSchema = Schema.Struct({
  sourceConversationId: Cuid2Schema,
  throughAssistantMessageId: Schema.optional(Cuid2Schema),
  newConversationId: Cuid2Schema,
  participantId: Cuid2Schema,
  readStateId: Cuid2Schema,
});

export const POSTHOG_SESSION_ID_MAX_LENGTH = 128;

export const PosthogSessionIdSchema = Schema.String.pipe(
  Schema.maxLength(POSTHOG_SESSION_ID_MAX_LENGTH),
);

export const AutoShareChoiceSchema = Schema.Union(
  Schema.TaggedStruct("share", { shareId: Cuid2Schema }),
  Schema.TaggedStruct("keepPrivate", {}),
);

export type AutoShareChoice = typeof AutoShareChoiceSchema.Type;

export const StartGenerationArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  streamId: Cuid2Schema,
  eventId: UlidSchema,
  assistantMessageId: Cuid2Schema,
  assistantEventId: UlidSchema,
  participantId: Schema.optional(Cuid2Schema),
  startedAt: Schema.Int,
  conversationType: Schema.optional(ConversationTypeSchema),
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
  posthogSessionId: Schema.optional(PosthogSessionIdSchema),
  userMessage: Schema.Struct({
    id: Cuid2Schema,
    content: Schema.Any,
  }),
  attachmentIds: Schema.optional(Schema.Array(Cuid2Schema)),
  autoShare: Schema.optional(AutoShareChoiceSchema),
});

export const ContinueGenerationArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  assistantMessageId: Cuid2Schema,
  streamId: Cuid2Schema,
  posthogSessionId: Schema.optional(PosthogSessionIdSchema),
});

export const EnqueueMessageArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  id: Cuid2Schema,
  content: Schema.Any,
  position: Schema.String,
  participantId: Schema.optional(Cuid2Schema),
  attachmentIds: Schema.optional(Schema.Array(Cuid2Schema)),
});

export const RemoveQueuedMessageArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  id: Cuid2Schema,
});

export const ResumeQueueArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
});

export const ReorderQueuedMessageArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  id: Cuid2Schema,
  position: Schema.String,
  beforeId: Schema.NullOr(Cuid2Schema),
  afterId: Schema.NullOr(Cuid2Schema),
});

export const SteerGenerationArgsSchema = Schema.Struct({
  ...Struct.omit(StartGenerationArgsSchema.fields, "autoShare"),
  queueRowId: Cuid2Schema,
});

export const SendQueuedMessageNowArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  queuedMessageId: Cuid2Schema,
  userMessageId: Cuid2Schema,
  streamId: Cuid2Schema,
  eventId: UlidSchema,
  assistantMessageId: Cuid2Schema,
  assistantEventId: UlidSchema,
  participantId: Schema.optional(Cuid2Schema),
  startedAt: Schema.Int,
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
});

export const ExecutePostArgsSchema = Schema.Struct({
  postId: Schema.String,
  conversationId: Cuid2Schema,
  participantId: Cuid2Schema,
  shareId: Cuid2Schema,
  systemEventId: Cuid2Schema,
  eventId: UlidSchema,
  assistantMessageId: Cuid2Schema,
  assistantEventId: UlidSchema,
  streamId: Cuid2Schema,
  startedAt: Schema.Int,
  conversationType: Schema.optional(ConversationTypeSchema),
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
  posthogSessionId: Schema.optional(PosthogSessionIdSchema),
  focusReplyId: Schema.optional(Schema.String),
  note: Schema.optional(Schema.Any),
  call: Schema.optional(ExecuteCallWindowSchema),
  voiceMemo: Schema.optional(ExecuteVoiceMemoWindowSchema),
});

export const CompactConversationArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  systemEventId: Cuid2Schema,
  eventId: UlidSchema,
  participantId: Schema.optional(Cuid2Schema),
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
  queuedMessageId: Schema.optional(Cuid2Schema),
});

export const EnqueueCompactionArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  id: Cuid2Schema,
  position: Schema.String,
  participantId: Schema.optional(Cuid2Schema),
});
