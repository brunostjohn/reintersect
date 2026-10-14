import { Schema } from "effect";
import { ConnectViewAuthorSchema } from "./connectViewAuthor";
import { ConnectViewReactionSchema } from "./connectViewReactions";
import { ConnectViewDocumentSchema, ConnectViewResourcesSchema } from "./connectViewResources";

export const CONNECT_VIEW_CHAT_SNIPPET_LENGTH = 140;

export const CONNECT_VIEW_CHAT_EXCERPT_LENGTH = 280;

export const ConnectViewSurfaceSchema = Schema.Literal("chat", "conversations");

export type ConnectViewSurface = Schema.Schema.Type<typeof ConnectViewSurfaceSchema>;

export const ConnectViewChatConversationSchema = Schema.Struct({
  id: Schema.String.annotations({ description: "Conversation (post) id" }),
  title: Schema.String,
  viewerPath: Schema.String.annotations({
    description: "The conversation's own page inside this link",
  }),
});

export type ConnectViewChatConversation = Schema.Schema.Type<
  typeof ConnectViewChatConversationSchema
>;

export const ConnectViewChatReplyTargetSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("message"),
    messageId: Schema.String,
    viewerPath: Schema.String.annotations({ description: "Permalink of the replied-to message" }),
    author: ConnectViewAuthorSchema,
    snippet: Schema.String.annotations({
      description:
        "Plain text of the replied-to message as this link shows it, at most CONNECT_VIEW_CHAT_SNIPPET_LENGTH characters; empty when it had no words",
    }),
    attachmentCount: Schema.Int,
  }),
  Schema.Struct({ kind: Schema.Literal("unavailable") }).annotations({
    description: "The replied-to message was deleted or is not shared through this link",
  }),
);

export type ConnectViewChatReplyTarget = Schema.Schema.Type<
  typeof ConnectViewChatReplyTargetSchema
>;

const ConnectViewChatRowBaseSchema = Schema.Struct({
  id: Schema.String.annotations({
    description: "Stream entry id: the row's place in the chat and its paging cursor",
  }),
  createdAt: Schema.DateTimeUtc.annotations({
    description:
      "The time to show: when a moved message was first said, otherwise when it was sent",
  }),
});

export const ConnectViewChatMessageRowSchema = Schema.Struct({
  ...ConnectViewChatRowBaseSchema.fields,
  kind: Schema.Literal("message"),
  messageId: Schema.String,
  viewerPath: Schema.String.annotations({ description: "Permalink of this message" }),
  author: ConnectViewAuthorSchema,
  content: ConnectViewDocumentSchema.annotations({
    description: "The sanitized body without image, file and video upload nodes; may be empty",
  }),
  gif: Schema.Boolean.annotations({
    description: "The body is one external image, a GIF sent as its own message",
  }),
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
  replyTo: Schema.NullOr(ConnectViewChatReplyTargetSchema),
  conversation: Schema.NullOr(ConnectViewChatConversationSchema).annotations({
    description: "The conversation this message is filed in, when this link can open it",
  }),
  reactions: Schema.Array(ConnectViewReactionSchema),
  fileIds: Schema.Array(
    Schema.String.annotations({
      description: "The attachment tray in content order; key into resources.files",
    }),
  ),
});

export type ConnectViewChatMessageRow = Schema.Schema.Type<typeof ConnectViewChatMessageRowSchema>;

export const ConnectViewChatAnchorRowSchema = Schema.Struct({
  ...ConnectViewChatRowBaseSchema.fields,
  kind: Schema.Literal("conversation"),
  conversation: ConnectViewChatConversationSchema,
  author: ConnectViewAuthorSchema,
  excerpt: Schema.String.annotations({
    description:
      "Plain text of the opening message as this link shows it, at most CONNECT_VIEW_CHAT_EXCERPT_LENGTH characters",
  }),
  replyCount: Schema.Int,
  lastActivityAt: Schema.DateTimeUtc,
});

export type ConnectViewChatAnchorRow = Schema.Schema.Type<typeof ConnectViewChatAnchorRowSchema>;

export const ConnectViewChatCallRowSchema = Schema.Struct({
  ...ConnectViewChatRowBaseSchema.fields,
  kind: Schema.Literal("call"),
  callId: Schema.String.annotations({ description: "Origin Call id; key into resources.calls" }),
  conversation: Schema.NullOr(ConnectViewChatConversationSchema),
});

export type ConnectViewChatCallRow = Schema.Schema.Type<typeof ConnectViewChatCallRowSchema>;

export const ConnectViewChatRowSchema = Schema.Union(
  ConnectViewChatMessageRowSchema,
  ConnectViewChatAnchorRowSchema,
  ConnectViewChatCallRowSchema,
);

export type ConnectViewChatRow = Schema.Schema.Type<typeof ConnectViewChatRowSchema>;

export const ConnectViewChatPageSchema = Schema.Struct({
  items: Schema.Array(ConnectViewChatRowSchema).annotations({
    description: "Oldest first. With no cursor and no around, the newest rows of the chat",
  }),
  previousCursor: Schema.NullOr(Schema.String),
  nextCursor: Schema.NullOr(Schema.String),
  anchorId: Schema.NullOr(Schema.String),
  resources: ConnectViewResourcesSchema,
});

export type ConnectViewChatPage = Schema.Schema.Type<typeof ConnectViewChatPageSchema>;
