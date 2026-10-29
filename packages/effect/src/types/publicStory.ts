import { Schema } from "effect";
import { ConversationPhaseSchema } from "#schema/circleChat";
import {
  ConnectViewAuthorSchema,
  ConnectViewDocumentSchema,
  ConnectViewResourcesSchema,
} from "#schema/connectView";
import { StoryPhaseSchema } from "#schema/stories";
import { PublicChatTurnSchema } from "#types/publicChatTurns";

export const PUBLIC_STORY_QUOTE_NODE = "storyQuote";

export const PublicStoryRegionSchema = Schema.Literal("now", "body", "live", "history");

export type PublicStoryRegion = typeof PublicStoryRegionSchema.Type;

export const PublicStoryPlaceSchema = Schema.Struct({
  name: Schema.String,
  emoji: Schema.NullOr(Schema.String),
});

export type PublicStoryPlace = typeof PublicStoryPlaceSchema.Type;

export const PublicStoryQuoteKindSchema = Schema.Literal(
  "message",
  "conversation",
  "call",
  "callMessage",
  "callSummary",
  "video",
);

export type PublicStoryQuoteKind = typeof PublicStoryQuoteKindSchema.Type;

export const PublicStoryQuoteAttrsSchema = Schema.Struct({
  kind: PublicStoryQuoteKindSchema,
  author: Schema.NullOr(
    Schema.Struct({ name: Schema.String, avatarUrl: Schema.NullOr(Schema.String) }),
  ),
  place: Schema.NullOr(PublicStoryPlaceSchema),
  at: Schema.NullOr(Schema.String),
});

export type PublicStoryQuoteAttrs = typeof PublicStoryQuoteAttrsSchema.Type;

export const PublicStoryMemoLineSchema = Schema.Struct({
  speaker: Schema.String,
  probable: Schema.Boolean,
  text: Schema.String,
});

export type PublicStoryMemoLine = typeof PublicStoryMemoLineSchema.Type;

export const PublicStoryMemoSchema = Schema.Struct({
  lines: Schema.Array(PublicStoryMemoLineSchema),
});

export type PublicStoryMemo = typeof PublicStoryMemoSchema.Type;

export const PublicStoryMessageSchema = Schema.Struct({
  id: Schema.String,
  author: ConnectViewAuthorSchema,
  createdAt: Schema.DateTimeUtc,
  content: ConnectViewDocumentSchema,
  fileIds: Schema.Array(Schema.String),
  memos: Schema.optional(Schema.Array(PublicStoryMemoSchema)),
});

export type PublicStoryMessage = typeof PublicStoryMessageSchema.Type;

export const PublicStoryAgentSchema = Schema.Struct({
  name: Schema.String,
  seed: Schema.String,
  harness: Schema.NullOr(Schema.Literal("claudeCode", "codex")),
});

export type PublicStoryAgent = typeof PublicStoryAgentSchema.Type;

export const PublicStoryConversationSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  phase: Schema.NullOr(ConversationPhaseSchema),
  whereStands: Schema.NullOr(Schema.String),
  circle: Schema.NullOr(PublicStoryPlaceSchema),
});

export type PublicStoryConversation = typeof PublicStoryConversationSchema.Type;

export const PublicStoryDecisionSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  summary: Schema.NullOr(Schema.String),
  decidedAt: Schema.DateTimeUtc,
  circle: Schema.NullOr(PublicStoryPlaceSchema),
});

export type PublicStoryDecision = typeof PublicStoryDecisionSchema.Type;

const blockFields = { id: Schema.String, region: PublicStoryRegionSchema };

export const PublicStoryBlockSchema = Schema.Union(
  Schema.TaggedStruct("prose", {
    ...blockFields,
    machine: Schema.Boolean,
    content: ConnectViewDocumentSchema,
  }),
  Schema.TaggedStruct("messageRun", {
    ...blockFields,
    circle: Schema.NullOr(PublicStoryPlaceSchema),
    messages: Schema.Array(PublicStoryMessageSchema),
  }),
  Schema.TaggedStruct("agentRun", {
    ...blockFields,
    title: Schema.String,
    agent: PublicStoryAgentSchema,
    turns: Schema.Array(PublicChatTurnSchema),
  }),
  Schema.TaggedStruct("conversations", {
    ...blockFields,
    items: Schema.Array(PublicStoryConversationSchema),
  }),
  Schema.TaggedStruct("decisions", {
    ...blockFields,
    items: Schema.Array(PublicStoryDecisionSchema),
  }),
);

export type PublicStoryBlock = typeof PublicStoryBlockSchema.Type;

export const PublicStoryMastheadSchema = Schema.Struct({
  emoji: Schema.NullOr(Schema.String),
  title: Schema.String,
  phase: StoryPhaseSchema,
  whereStands: Schema.NullOr(Schema.String),
  people: Schema.Array(ConnectViewAuthorSchema),
});

export type PublicStoryMasthead = typeof PublicStoryMastheadSchema.Type;

export const PublicStoryPayloadSchema = Schema.Struct({
  masthead: PublicStoryMastheadSchema,
  blocks: Schema.Array(PublicStoryBlockSchema),
  resources: ConnectViewResourcesSchema,
});

export type PublicStoryPayload = typeof PublicStoryPayloadSchema.Type;
