import { HttpApiSchema, Multipart } from "@effect/platform";
import { Schema } from "effect";
import { ReintersectDocumentSchema } from "./documents";
import {
  ReintersectCircleSlugSchema,
  ReintersectConversationIdSchema,
  ReintersectCursorSchema,
  ReintersectFileIdSchema,
  ReintersectMimeTypeSchema,
  ReintersectNonBlankStringSchema,
  ReintersectReplyIdSchema,
} from "./primitives";
import { reintersectApiStrictAnnotations } from "./strict";

export const ReintersectListUrlParamsSchema = Schema.Struct({
  cursor: Schema.optional(ReintersectCursorSchema),
  limit: Schema.optional(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 100))),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectCirclePathSchema = Schema.Struct({
  slug: ReintersectCircleSlugSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectConversationPathSchema = Schema.Struct({
  conversationId: ReintersectConversationIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectReplyPathSchema = Schema.Struct({
  replyId: ReintersectReplyIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectFilePathSchema = Schema.Struct({
  fileId: ReintersectFileIdSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectCreateReplyPayloadSchema = Schema.Struct({
  content: ReintersectDocumentSchema,
  parentReplyId: Schema.optional(ReintersectReplyIdSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectUpdateReplyPayloadSchema = Schema.Struct({
  content: ReintersectDocumentSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectFileUploadPayloadSchema = HttpApiSchema.Multipart(
  Schema.Struct({
    file: Multipart.SingleFileSchema,
    name: ReintersectNonBlankStringSchema,
    mimeType: ReintersectMimeTypeSchema,
  }),
  { fieldMimeTypes: [] },
).annotations(reintersectApiStrictAnnotations);
