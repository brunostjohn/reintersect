import { Schema } from "effect";
import { ConnectPeerKindSchema, ConnectViewAuthorSchema } from "./connectViewAuthor";
import { ConnectViewSurfaceSchema } from "./connectViewChat";
import { ConnectViewReactionSchema } from "./connectViewReactions";
import { ConnectViewDocumentSchema, ConnectViewResourcesSchema } from "./connectViewResources";

export * from "./connectViewAuthor";
export * from "./connectViewCalls";
export * from "./connectViewChat";
export * from "./connectViewGate";
export * from "./connectViewMedia";
export * from "./connectViewOpened";
export * from "./connectViewReactions";
export * from "./connectViewResources";

export const ConnectViewPeerSchema = Schema.Struct({
  id: Schema.String,
  organizationId: Schema.NullOr(Schema.String),
  name: Schema.String,
  kind: ConnectPeerKindSchema,
  status: Schema.Literal("active", "paused", "disconnected"),
  avatarUrl: Schema.NullOr(Schema.String),
});

export type ConnectViewPeer = Schema.Schema.Type<typeof ConnectViewPeerSchema>;

export const ConnectViewCircleSchema = Schema.Struct({
  connectionId: Schema.String,
  circleName: Schema.String,
  circleEmoji: Schema.NullOr(Schema.String),
  circleDescription: Schema.NullOr(Schema.String),
  bannerUrl: Schema.NullOr(Schema.String),
  bannerSeed: Schema.String,
  hostOrganizationId: Schema.String,
  hostWorkspaceName: Schema.String,
  hostWorkspaceLogoUrl: Schema.NullOr(Schema.String),
  peers: Schema.Array(ConnectViewPeerSchema),
  memberCount: Schema.Int,
  members: Schema.Array(ConnectViewAuthorSchema),
  recentAuthors: Schema.Array(ConnectViewAuthorSchema),
  status: Schema.Literal("active", "paused", "revoked", "disconnected"),
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
  conversationCount: Schema.Int,
  decisionCount: Schema.Int,
  surface: Schema.optionalWith(ConnectViewSurfaceSchema, {
    default: () => "conversations" as const,
  }),
});

export type ConnectViewCircle = Schema.Schema.Type<typeof ConnectViewCircleSchema>;

export const ConnectViewDecisionSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  summary: Schema.String,
  resolvedAt: Schema.DateTimeUtc,
  url: Schema.String,
});

export type ConnectViewDecision = Schema.Schema.Type<typeof ConnectViewDecisionSchema>;

const ConnectViewConversationBaseSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  author: ConnectViewAuthorSchema,
  createdAt: Schema.DateTimeUtc,
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
  lastActivityAt: Schema.DateTimeUtc,
  replyCount: Schema.Int,
  decision: Schema.NullOr(ConnectViewDecisionSchema),
  reactions: Schema.Array(ConnectViewReactionSchema),
  fromChat: Schema.optionalWith(Schema.Boolean, { default: () => false }).annotations({
    description:
      "The conversation was made from the chat: its author is whoever wrote its first message, its body is empty and replyCount counts its messages",
  }),
});

export const ConnectViewConversationSummarySchema = Schema.Struct({
  ...ConnectViewConversationBaseSchema.fields,
  preview: ConnectViewDocumentSchema,
  participants: Schema.Array(ConnectViewAuthorSchema),
});

export type ConnectViewConversationSummary = Schema.Schema.Type<
  typeof ConnectViewConversationSummarySchema
>;

export const ConnectViewConversationPageSchema = Schema.Struct({
  items: Schema.Array(ConnectViewConversationSummarySchema),
  olderCursor: Schema.NullOr(Schema.String),
  newerCursor: Schema.NullOr(Schema.String),
  anchorId: Schema.NullOr(Schema.String),
  resources: ConnectViewResourcesSchema,
});

export type ConnectViewConversationPage = Schema.Schema.Type<
  typeof ConnectViewConversationPageSchema
>;

const ConnectViewFileIdsSchema = Schema.Array(
  Schema.String.annotations({ description: "Key into resources.files" }),
);

export const ConnectViewConversationSchema = Schema.Struct({
  ...ConnectViewConversationBaseSchema.fields,
  content: ConnectViewDocumentSchema,
  fileIds: ConnectViewFileIdsSchema,
  callIds: Schema.Array(
    Schema.String.annotations({ description: "Key into resources.calls, newest call first" }),
  ),
  participants: Schema.Array(ConnectViewAuthorSchema),
  resources: ConnectViewResourcesSchema,
});

export type ConnectViewConversation = Schema.Schema.Type<typeof ConnectViewConversationSchema>;

export const ConnectViewReplyRowSchema = Schema.Struct({
  kind: Schema.Literal("reply"),
  id: Schema.String,
  author: ConnectViewAuthorSchema,
  content: ConnectViewDocumentSchema,
  createdAt: Schema.DateTimeUtc,
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
  repliesToId: Schema.NullOr(Schema.String),
  reactions: Schema.Array(ConnectViewReactionSchema),
  fileIds: ConnectViewFileIdsSchema,
  sortPath: Schema.String,
  depth: Schema.Literal(0, 1),
  rootReplyId: Schema.String,
});

export type ConnectViewReplyRow = Schema.Schema.Type<typeof ConnectViewReplyRowSchema>;

const ConnectViewEventRowBaseSchema = Schema.Struct({
  kind: Schema.Literal("event"),
  id: Schema.String,
  sortPath: Schema.String,
  createdAt: Schema.DateTimeUtc,
  actor: Schema.NullOr(ConnectViewAuthorSchema),
});

export const ConnectViewEventRowSchema = Schema.Union(
  Schema.Struct({
    ...ConnectViewEventRowBaseSchema.fields,
    eventKind: Schema.Literal("postResolved", "postDecisionUpdated"),
    decisionId: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    ...ConnectViewEventRowBaseSchema.fields,
    eventKind: Schema.Literal("postMentioned"),
    source: Schema.Struct({
      postId: Schema.String,
      title: Schema.String,
      viewerPath: Schema.String,
      replyId: Schema.NullOr(Schema.String),
    }),
  }),
  Schema.Struct({
    ...ConnectViewEventRowBaseSchema.fields,
    eventKind: Schema.Literal("callStarted", "callEnded", "callMoved"),
    callId: Schema.String.annotations({ description: "Origin Call id; key into resources.calls" }),
    callScheduledFor: Schema.NullOr(Schema.DateTimeUtc),
  }),
);

export type ConnectViewEventRow = Schema.Schema.Type<typeof ConnectViewEventRowSchema>;

export const ConnectViewReplyPageSchema = Schema.Struct({
  items: Schema.Array(Schema.Union(ConnectViewReplyRowSchema, ConnectViewEventRowSchema)),
  previousCursor: Schema.NullOr(Schema.String),
  nextCursor: Schema.NullOr(Schema.String),
  anchorId: Schema.NullOr(Schema.String),
  resources: ConnectViewResourcesSchema,
});

export type ConnectViewReplyPage = Schema.Schema.Type<typeof ConnectViewReplyPageSchema>;

export const ConnectViewStartSchema = Schema.Struct({ inviteToken: Schema.String });
