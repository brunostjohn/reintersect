import { Schema } from "effect";
import { ReintersectDocumentSchema } from "./documents";
import {
  ReintersectConversationIdSchema,
  ReintersectHttpUrlSchema,
  ReintersectNonBlankStringSchema,
} from "./primitives";
import { reintersectApiStrictAnnotations } from "./strict";

export const STREAM_UNSUPPORTED_NODE_TYPES = [
  "mention",
  "file",
  "image",
  "filePlaceholder",
  "imagePlaceholder",
] as const;

/** Schema for one event posted to an app stream webhook URL. */
export const ReintersectStreamEventPayloadSchema = Schema.Struct({
  title: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(300))),
  body: Schema.optional(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(40_000))),
  document: Schema.optional(ReintersectDocumentSchema),
  thread_key: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(200))),
  name: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(80))),
  avatar_url: Schema.optional(
    Schema.String.pipe(Schema.maxLength(2048), Schema.pattern(/^https:\/\/\S+$/i)),
  ),
  idempotency_key: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(200))),
})
  .annotations(reintersectApiStrictAnnotations)
  .pipe(
    Schema.filter((payload) => (payload.body === undefined) !== (payload.document === undefined), {
      message: () => "Provide exactly one of body or document.",
    }),
  );

/** Schema for the response to an accepted app stream event. */
export const ReintersectStreamEventResponseSchema = Schema.Struct({
  ok: Schema.Literal(true),
  conversation_id: ReintersectConversationIdSchema,
  url: ReintersectHttpUrlSchema,
  created: Schema.Boolean,
});

/** Schema for the reason an app stream event was rejected. */
export const ReintersectStreamErrorCodeSchema = Schema.Literal(
  "invalid_payload",
  "invalid_token",
  "stream_revoked",
  "rate_limited",
  "payload_too_large",
);

/** Schema for the response to a rejected app stream event. */
export const ReintersectStreamErrorResponseSchema = Schema.Struct({
  ok: Schema.Literal(false),
  error: ReintersectStreamErrorCodeSchema,
  message: Schema.String,
  retry_after_seconds: Schema.optional(Schema.Int),
});
