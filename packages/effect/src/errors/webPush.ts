import { Schema } from "effect";

export class WebPushSendError extends Schema.TaggedError<WebPushSendError>()("WebPushSendError", {
  statusCode: Schema.optional(Schema.Number),
}) {}
