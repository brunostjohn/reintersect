import { Schema } from "effect";
import {
  ConnectViewAuthorSchema,
  ConnectViewConversationSchema,
  ConnectViewDecisionSchema,
  ConnectViewReplyPageSchema,
  ConnectViewResourcesSchema,
} from "#schema/connectView";
import { PassportSchema } from "#types/passport";
import {
  PublicChatConversationPayloadSchema,
  PublicChatMessagePayloadSchema,
} from "#types/publicChat";
import { PublicChatTurnSchema } from "#types/publicChatTurns";
import { PublicStoryPayloadSchema } from "#types/publicStory";

export * from "#types/publicChat";
export * from "#types/publicChatTurns";
export {
  type PublicLinkKind,
  PublicLinkKindSchema,
  type PublicLinkShape,
  PublicLinkShapeSchema,
} from "#types/publicLinkKind";
export * from "#types/publicStory";

export const PublicPostPayloadSchema = Schema.Struct({
  conversation: ConnectViewConversationSchema,
  replies: Schema.NullOr(ConnectViewReplyPageSchema),
});

export type PublicPostPayload = typeof PublicPostPayloadSchema.Type;

export const PublicDecisionPayloadSchema = Schema.Struct({
  decision: ConnectViewDecisionSchema,
  post: Schema.Struct({ title: Schema.String, author: ConnectViewAuthorSchema }),
  resources: ConnectViewResourcesSchema,
});

export type PublicDecisionPayload = typeof PublicDecisionPayloadSchema.Type;

export const PublicChatPayloadSchema = Schema.Struct({
  agent: Schema.Struct({
    name: Schema.String,
    seed: Schema.String,
    harness: Schema.NullOr(Schema.Literal("claudeCode", "codex")),
  }),
  owner: ConnectViewAuthorSchema,
  turns: Schema.Array(PublicChatTurnSchema),
  resources: ConnectViewResourcesSchema,
});

export type PublicChatPayload = typeof PublicChatPayloadSchema.Type;

export const PublicPassportPayloadSchema = Schema.Struct({
  passport: PassportSchema,
  showPeople: Schema.Boolean,
});

export type PublicPassportPayload = typeof PublicPassportPayloadSchema.Type;

const PublicLinkBaseSchema = Schema.Struct({
  link: Schema.Struct({
    title: Schema.String,
    snapshotAt: Schema.DateTimeUtc,
    includeReplies: Schema.Boolean,
  }),
  workspace: Schema.Struct({
    name: Schema.String,
    logoUrl: Schema.NullOr(Schema.String),
    seed: Schema.String,
  }),
  circle: Schema.NullOr(
    Schema.Struct({ name: Schema.String, emoji: Schema.NullOr(Schema.String) }),
  ),
  sharer: ConnectViewAuthorSchema,
});

export const PublicLinkSchema = Schema.Union(
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("post"),
    payload: PublicPostPayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("decision"),
    payload: PublicDecisionPayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("agentChat"),
    payload: PublicChatPayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("passport"),
    payload: PublicPassportPayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("chatMessage"),
    payload: PublicChatMessagePayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("chatConversation"),
    payload: PublicChatConversationPayloadSchema,
  }),
  Schema.Struct({
    ...PublicLinkBaseSchema.fields,
    kind: Schema.Literal("story"),
    payload: PublicStoryPayloadSchema,
  }),
);

export type PublicLink = typeof PublicLinkSchema.Type;

export type PublicLinkEncoded = typeof PublicLinkSchema.Encoded;

export const PublicLinkMediaSchema = Schema.Struct({
  fileId: Schema.String,
  kind: Schema.Literal("image", "file", "videoPoster"),
  name: Schema.optional(Schema.String),
  size: Schema.optional(Schema.Number),
  messageId: Schema.optional(Schema.String),
});

export type PublicLinkMedia = typeof PublicLinkMediaSchema.Type;
