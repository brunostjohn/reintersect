import { AgentClientToolNameSchema, Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";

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

export const CopyConversationArgsSchema = Schema.Struct({
  sourceConversationId: Cuid2Schema,
  newConversationId: Cuid2Schema,
  participantId: Cuid2Schema,
  readStateId: Cuid2Schema,
});
