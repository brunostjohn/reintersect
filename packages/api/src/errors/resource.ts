import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** The circle is missing or not visible to the caller. */
export class ReintersectApiCircleNotFoundError extends Schema.TaggedError<ReintersectApiCircleNotFoundError>(
  "ReintersectApiCircleNotFoundError",
)(
  "ReintersectApiCircleNotFoundError",
  { ...commonErrorFields, slug: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

/** The conversation is missing or not visible to the caller. */
export class ReintersectApiConversationNotFoundError extends Schema.TaggedError<ReintersectApiConversationNotFoundError>(
  "ReintersectApiConversationNotFoundError",
)(
  "ReintersectApiConversationNotFoundError",
  { ...commonErrorFields, conversationId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

/** The reply is missing or not visible to the caller. */
export class ReintersectApiReplyNotFoundError extends Schema.TaggedError<ReintersectApiReplyNotFoundError>(
  "ReintersectApiReplyNotFoundError",
)(
  "ReintersectApiReplyNotFoundError",
  { ...commonErrorFields, replyId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

/** The file is missing or not visible to the caller. */
export class ReintersectApiFileNotFoundError extends Schema.TaggedError<ReintersectApiFileNotFoundError>(
  "ReintersectApiFileNotFoundError",
)(
  "ReintersectApiFileNotFoundError",
  { ...commonErrorFields, fileId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

/** The caller can read the reply but is not allowed to edit it. */
export class ReintersectApiReplyNotOwnedError extends Schema.TaggedError<ReintersectApiReplyNotOwnedError>(
  "ReintersectApiReplyNotOwnedError",
)(
  "ReintersectApiReplyNotOwnedError",
  { ...commonErrorFields, replyId: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}

/** The requested subreply would exceed the supported nesting depth. */
export class ReintersectApiReplyNestingLimitError extends Schema.TaggedError<ReintersectApiReplyNestingLimitError>(
  "ReintersectApiReplyNestingLimitError",
)(
  "ReintersectApiReplyNestingLimitError",
  { ...commonErrorFields, parentReplyId: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}
