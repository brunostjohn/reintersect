import { Schema } from "effect";

export class AddNotificationError extends Schema.TaggedError<AddNotificationError>(
  "AddNotificationError",
)("AddNotificationError", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class FailedToFindNotificationForJobError extends Schema.TaggedError<FailedToFindNotificationForJobError>(
  "FailedToFindNotificationForJobError",
)("FailedToFindNotificationForJobError", {
  jobId: Schema.String,
}) {}
