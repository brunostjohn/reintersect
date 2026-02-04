import { Schema } from "effect";

export class CreateQueueError extends Schema.TaggedError<CreateQueueError>("CreateQueueError")(
  "CreateQueueError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class AddNotificationError extends Schema.TaggedError<AddNotificationError>(
  "AddNotificationError",
)("AddNotificationError", {
  originalError: Schema.Option(Schema.Any),
}) {}
