import type { StagedEntry } from "./types";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Schema } from "effect";

const StagedTargetSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("circle"),
    teamId: Schema.String,
    postId: Schema.UndefinedOr(Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("direct"), toMemberId: Schema.String }),
);

const StagedEntryFileSchema = Schema.Struct({
  localId: Schema.String,
  kind: Schema.Literal("image", "video", "file", "longText", "voice"),
  blob: Schema.instanceOf(Blob),
  fileName: Schema.String,
  mimeType: Schema.String,
  fileSize: Schema.Number,
  excerpt: Schema.optional(Schema.String),
  lineCount: Schema.optional(Schema.Number),
  durationMs: Schema.optional(Schema.Number),
  voice: Schema.optional(
    Schema.Struct({
      durationMs: Schema.Number,
      peaks: Schema.Array(Schema.Number),
      mimeType: Schema.String,
    }),
  ),
  details: Schema.optional(
    Schema.Struct({ pages: Schema.NullOr(Schema.Number), preview: Schema.NullOr(Schema.String) }),
  ),
  uploadedId: Schema.optional(Schema.String),
  node: Schema.optional(JsonContentSchema),
  failed: Schema.optional(Schema.Boolean),
});

export const StagedEntrySchema: Schema.Schema<StagedEntry> = Schema.Struct({
  messageId: Schema.String,
  memberId: Schema.String,
  target: StagedTargetSchema,
  composerKey: Schema.String,
  body: JsonContentSchema,
  replyToMessageId: Schema.UndefinedOr(Schema.String),
  memo: Schema.Boolean,
  product: Schema.String,
  sentAt: Schema.Number,
  order: Schema.Number,
  queue: Schema.String,
  conversationIds: Schema.UndefinedOr(
    Schema.Struct({ conversationId: Schema.String, reverseConversationId: Schema.String }),
  ),
  files: Schema.Array(StagedEntryFileSchema),
  state: Schema.Literal("pending", "failed", "gone"),
  confirmedAt: Schema.optional(Schema.Number),
});
