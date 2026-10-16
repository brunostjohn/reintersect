import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import {
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectDocumentSchema } from "#schemas/documents";
import {
  ReintersectCircleIdSchema,
  ReintersectConversationIdSchema,
  ReintersectHttpUrlSchema,
  ReintersectNonBlankStringSchema,
} from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppScopeMissingError } from "./errors";
import { ReintersectAppCircleNotFoundError } from "./knowledgeErrors";
import { ReintersectAppHttpsUrlSchema } from "./primitives";
import { ReintersectAppInstallMiddleware } from "./server";

export const REINTERSECT_APP_STREAM_MARKDOWN_MAX_LENGTH = 40_000;

export const ReintersectAppStreamPersonaSchema = Schema.Struct({
  name: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(80))),
  avatarUrl: Schema.optional(ReintersectAppHttpsUrlSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppStreamEventPayloadSchema = Schema.Struct({
  circleId: ReintersectCircleIdSchema,
  threadKey: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(200))),
  title: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(300))),
  content: Schema.optional(ReintersectDocumentSchema),
  markdown: Schema.optional(
    Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(REINTERSECT_APP_STREAM_MARKDOWN_MAX_LENGTH),
    ),
  ),
  persona: Schema.optional(ReintersectAppStreamPersonaSchema),
  idempotencyKey: Schema.optional(ReintersectNonBlankStringSchema.pipe(Schema.maxLength(200))),
})
  .annotations(reintersectApiStrictAnnotations)
  .pipe(
    Schema.filter(
      (payload) => (payload.content === undefined) !== (payload.markdown === undefined),
      { message: () => "Provide exactly one of content or markdown." },
    ),
  );

export const ReintersectAppStreamEventSchema = Schema.Struct({
  conversationId: ReintersectConversationIdSchema,
  url: ReintersectHttpUrlSchema,
  created: Schema.Boolean,
});

export class ReintersectAppStreamRevokedError extends Schema.TaggedError<ReintersectAppStreamRevokedError>()(
  "ReintersectAppStreamRevokedError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 410 }),
) {}

export class ReintersectAppStreamInvalidPayloadError extends Schema.TaggedError<ReintersectAppStreamInvalidPayloadError>()(
  "ReintersectAppStreamInvalidPayloadError",
  {
    ...commonErrorFields,
    reason: Schema.Literal("invalid_document", "unsupported_node", "empty"),
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export const ReintersectAppStreamsSendEventError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
  ReintersectApiRateLimitExceededError,
  ReintersectAppScopeMissingError,
  ReintersectAppCircleNotFoundError,
  ReintersectAppStreamRevokedError,
  ReintersectAppStreamInvalidPayloadError,
);

export const ReintersectAppStreamsApi = HttpApiGroup.make("streams").add(
  HttpApiEndpoint.post("sendEvent", "/v0/streams/events")
    .setPayload(ReintersectAppStreamEventPayloadSchema)
    .addSuccess(ReintersectAppStreamEventSchema)
    .addError(ReintersectAppStreamsSendEventError)
    .middleware(ReintersectAppInstallMiddleware),
);
