import { Schema } from "effect";

export class CreateWorkerError extends Schema.TaggedError<CreateWorkerError>("CreateWorkerError")(
  "CreateWorkerError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class CreateQueueError extends Schema.TaggedError<CreateQueueError>("CreateQueueError")(
  "CreateQueueError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}
