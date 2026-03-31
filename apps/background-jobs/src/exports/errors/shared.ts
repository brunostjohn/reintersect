import { Schema } from "effect";

export class CreateQueueError extends Schema.TaggedError<CreateQueueError>("CreateQueueError")(
  "CreateQueueError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}
