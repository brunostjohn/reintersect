import { Schema } from "effect";
import { ConnectViewAuthorSchema, ConnectViewDocumentSchema } from "#schema/connectView";

export const PublicChatStepIconSchema = Schema.Literal(
  "alert",
  "ban",
  "brain",
  "bookOpen",
  "bot",
  "camera",
  "check",
  "connection",
  "dot",
  "eye",
  "file",
  "folderOpen",
  "folderSearch",
  "github",
  "git",
  "globe",
  "listTodo",
  "plan",
  "pullRequest",
  "pencil",
  "pointer",
  "questions",
  "search",
  "skill",
  "smile",
  "terminal",
  "toolkit",
  "tools",
  "upload",
  "workbench",
);

export type PublicChatStepIcon = typeof PublicChatStepIconSchema.Type;

export const PublicChatPartSchema = Schema.Union(
  Schema.TaggedStruct("text", { markdown: Schema.String }),
  Schema.TaggedStruct("step", {
    title: Schema.String,
    icon: PublicChatStepIconSchema,
    count: Schema.Int.pipe(Schema.positive()),
  }),
);

export type PublicChatPart = typeof PublicChatPartSchema.Type;

export const PublicChatTurnSchema = Schema.Union(
  Schema.TaggedStruct("user", {
    id: Schema.String,
    createdAt: Schema.DateTimeUtc,
    author: ConnectViewAuthorSchema,
    content: ConnectViewDocumentSchema,
    fileIds: Schema.Array(Schema.String),
  }),
  Schema.TaggedStruct("assistant", {
    id: Schema.String,
    createdAt: Schema.DateTimeUtc,
    parts: Schema.Array(PublicChatPartSchema),
  }),
);

export type PublicChatTurn = typeof PublicChatTurnSchema.Type;
