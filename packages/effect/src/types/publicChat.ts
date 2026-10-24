import { Schema } from "effect";
import { ConversationPhaseSchema } from "#schema/circleChat";
import {
  ConnectViewAuthorSchema,
  ConnectViewDecisionSchema,
  ConnectViewDocumentSchema,
  ConnectViewReactionSchema,
  ConnectViewResourcesSchema,
} from "#schema/connectView";

export const PublicChatReplyTargetSchema = Schema.Union(
  Schema.TaggedStruct("message", {
    messageId: Schema.String,
    author: ConnectViewAuthorSchema,
    snippet: Schema.String,
    attachmentCount: Schema.Int,
    onPage: Schema.Boolean,
  }),
  Schema.TaggedStruct("unavailable", {}),
);

export type PublicChatReplyTarget = typeof PublicChatReplyTargetSchema.Type;

export const PublicChatRunStateSchema = Schema.Literal("running", "succeeded", "failed");

export type PublicChatRunState = typeof PublicChatRunStateSchema.Type;

export const PublicChatAgentCardSchema = Schema.Struct({
  kind: Schema.Literal("run", "decision", "chat"),
  title: Schema.NullOr(Schema.String),
  state: Schema.NullOr(PublicChatRunStateSchema),
});

export type PublicChatAgentCard = typeof PublicChatAgentCardSchema.Type;

const PublicChatMessageFields = {
  id: Schema.String,
  author: ConnectViewAuthorSchema,
  createdAt: Schema.DateTimeUtc,
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
  content: ConnectViewDocumentSchema,
  fileIds: Schema.Array(Schema.String),
  gif: Schema.Boolean,
  replyTo: Schema.NullOr(PublicChatReplyTargetSchema),
  reactions: Schema.Array(ConnectViewReactionSchema),
  cards: Schema.Array(PublicChatAgentCardSchema),
};

export const PublicChatMessageSchema = Schema.Struct(PublicChatMessageFields);

export type PublicChatMessage = typeof PublicChatMessageSchema.Type;

export const PublicChatItemSchema = Schema.Union(
  Schema.TaggedStruct("message", PublicChatMessageFields),
  Schema.TaggedStruct("call", {
    id: Schema.String,
    at: Schema.DateTimeUtc,
    title: Schema.NullOr(Schema.String),
    startedAt: Schema.NullOr(Schema.DateTimeUtc),
    durationSeconds: Schema.NullOr(Schema.Number),
    participantCount: Schema.Int,
  }),
  Schema.TaggedStruct("callTopic", {
    id: Schema.String,
    at: Schema.DateTimeUtc,
    callTitle: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("run", {
    id: Schema.String,
    at: Schema.DateTimeUtc,
    title: Schema.NullOr(Schema.String),
    state: PublicChatRunStateSchema,
    startedBy: Schema.NullOr(ConnectViewAuthorSchema),
  }),
  Schema.TaggedStruct("decision", {
    id: Schema.String,
    at: Schema.DateTimeUtc,
    decisionId: Schema.String,
    title: Schema.String,
  }),
  Schema.TaggedStruct("agreed", {
    id: Schema.String,
    at: Schema.DateTimeUtc,
    statement: Schema.String,
  }),
);

export type PublicChatItem = typeof PublicChatItemSchema.Type;

export const PublicChatCardSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  whereStands: Schema.NullOr(Schema.String),
  lineShown: Schema.optionalWith(Schema.Boolean, { default: () => true }),
  status: Schema.Struct({
    phase: ConversationPhaseSchema,
    engaged: Schema.optionalWith(Schema.Boolean, { default: () => true }),
    label: Schema.NullOr(Schema.String),
    icon: Schema.NullOr(Schema.String),
    waitingOn: Schema.Array(ConnectViewAuthorSchema),
  }),
  agreed: Schema.NullOr(
    Schema.Struct({
      statement: Schema.String,
      at: Schema.DateTimeUtc,
      by: Schema.Array(ConnectViewAuthorSchema),
    }),
  ),
  decision: Schema.NullOr(ConnectViewDecisionSchema),
  openQuestions: Schema.Array(
    Schema.Struct({
      messageId: Schema.String,
      askedBy: ConnectViewAuthorSchema,
      text: Schema.String,
    }),
  ),
  people: Schema.Array(ConnectViewAuthorSchema),
  startedBy: ConnectViewAuthorSchema,
  startedAt: Schema.DateTimeUtc,
  lastMessageAt: Schema.DateTimeUtc,
  messageCount: Schema.Int,
});

export type PublicChatCard = typeof PublicChatCardSchema.Type;

export const PublicChatOpeningSchema = Schema.Struct({
  author: ConnectViewAuthorSchema,
  createdAt: Schema.DateTimeUtc,
  content: ConnectViewDocumentSchema,
  fileIds: Schema.Array(Schema.String),
});

export type PublicChatOpening = typeof PublicChatOpeningSchema.Type;

export const PublicChatMessagePayloadSchema = Schema.Struct({
  message: PublicChatMessageSchema,
  conversation: Schema.NullOr(Schema.Struct({ title: Schema.String })),
  resources: ConnectViewResourcesSchema,
});

export type PublicChatMessagePayload = typeof PublicChatMessagePayloadSchema.Type;

export const PublicChatConversationPayloadSchema = Schema.Union(
  Schema.Struct({
    shape: Schema.Literal("whole"),
    card: PublicChatCardSchema,
    opening: Schema.NullOr(PublicChatOpeningSchema),
    items: Schema.Array(PublicChatItemSchema),
    omitted: Schema.Int,
    resources: ConnectViewResourcesSchema,
  }),
  Schema.Struct({
    shape: Schema.Literal("outcome"),
    card: PublicChatCardSchema,
    resources: ConnectViewResourcesSchema,
  }),
);

export type PublicChatConversationPayload = typeof PublicChatConversationPayloadSchema.Type;
