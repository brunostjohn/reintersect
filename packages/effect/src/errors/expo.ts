import { Schema } from "effect";

export class SendPushNotificationError extends Schema.TaggedError<SendPushNotificationError>(
  "SendPushNotificationError",
)("SendPushNotificationError", {
  originalError: Schema.Any,
}) {}

export class GetPushNotificationReceiptsError extends Schema.TaggedError<GetPushNotificationReceiptsError>(
  "GetPushNotificationReceiptsError",
)("GetPushNotificationReceiptsError", {
  originalError: Schema.Any,
}) {}

export type AnyExpoCause = SendPushNotificationError | GetPushNotificationReceiptsError;

export class ExpoError extends Schema.TaggedError<ExpoError>("ExpoError")("ExpoError", {
  message: Schema.String,
  cause: Schema.Option(Schema.Union(SendPushNotificationError, GetPushNotificationReceiptsError)),
}) {}
