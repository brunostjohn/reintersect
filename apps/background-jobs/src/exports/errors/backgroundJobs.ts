import { Schema } from "effect";

export class GetQueueError extends Schema.TaggedError<GetQueueError>("GetQueueError")(
  "GetQueueError",
  {
    jobId: Schema.String,
    originalError: Schema.Option(Schema.Any),
  },
) {}

export class AddJobError extends Schema.TaggedError<AddJobError>("AddJobError")("AddJobError", {
  jobId: Schema.String,
  originalError: Schema.Option(Schema.Any),
}) {}

export class CreateWorkerError extends Schema.TaggedError<CreateWorkerError>("CreateWorkerError")(
  "CreateWorkerError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}
