import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class DevQueueNotFoundError extends Schema.TaggedError<DevQueueNotFoundError>()(
  "DevQueueNotFoundError",
  { jobId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class DevJobNotFoundError extends Schema.TaggedError<DevJobNotFoundError>()(
  "DevJobNotFoundError",
  { jobId: Schema.String, id: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class DevJobActionBlockedError extends Schema.TaggedError<DevJobActionBlockedError>()(
  "DevJobActionBlockedError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class DevQueueOperationError extends Schema.TaggedError<DevQueueOperationError>()(
  "DevQueueOperationError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 500 }),
) {}

export class DevCronNotFoundError extends Schema.TaggedError<DevCronNotFoundError>()(
  "DevCronNotFoundError",
  { schedulerId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class DevCronOperationError extends Schema.TaggedError<DevCronOperationError>()(
  "DevCronOperationError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 500 }),
) {}

export class DevPostTargetNotFoundError extends Schema.TaggedError<DevPostTargetNotFoundError>()(
  "DevPostTargetNotFoundError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class DevPostOperationError extends Schema.TaggedError<DevPostOperationError>()(
  "DevPostOperationError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 500 }),
) {}

export const DevJobListStateSchema = Schema.Literal(
  "active",
  "completed",
  "delayed",
  "failed",
  "paused",
  "prioritized",
  "waiting",
  "waiting-children",
);

export type DevJobListState = typeof DevJobListStateSchema.Type;

export const DevJobStateSchema = Schema.Literal(...DevJobListStateSchema.literals, "unknown");

export type DevJobState = typeof DevJobStateSchema.Type;

export const DevQueueCountsSchema = Schema.Struct({
  active: Schema.Number,
  completed: Schema.Number,
  delayed: Schema.Number,
  failed: Schema.Number,
  paused: Schema.Number,
  prioritized: Schema.Number,
  waiting: Schema.Number,
  waitingChildren: Schema.Number,
});

export type DevQueueCounts = typeof DevQueueCountsSchema.Type;

export const DevQueueSummarySchema = Schema.Struct({
  jobId: Schema.String,
  queueName: Schema.String,
  isPaused: Schema.Boolean,
  counts: DevQueueCountsSchema,
});

export type DevQueueSummary = typeof DevQueueSummarySchema.Type;

export const DevJobSummarySchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  state: DevJobStateSchema,
  attemptsMade: Schema.Number,
  timestamp: Schema.Number,
  delay: Schema.Number,
  processedOn: Schema.OptionFromUndefinedOr(Schema.Number),
  finishedOn: Schema.OptionFromUndefinedOr(Schema.Number),
  failedReason: Schema.OptionFromUndefinedOr(Schema.String),
});

export type DevJobSummary = typeof DevJobSummarySchema.Type;

export const DevJobDetailSchema = Schema.Struct({
  ...DevJobSummarySchema.fields,
  data: Schema.String,
  opts: Schema.String,
  returnvalue: Schema.String,
  stacktrace: Schema.Array(Schema.String),
  redacted: Schema.Boolean,
});

export type DevJobDetail = typeof DevJobDetailSchema.Type;

export const DevQueuesApi = HttpApi.make("DevQueuesApi").add(
  HttpApiGroup.make("DevQueues")
    .add(
      HttpApiEndpoint.get("listQueues", "/dev/queues")
        .addSuccess(Schema.Array(DevQueueSummarySchema))
        .addError(DevQueueOperationError),
    )
    .add(
      HttpApiEndpoint.get("listJobs", "/dev/queues/:jobId/jobs")
        .setPath(Schema.Struct({ jobId: Schema.String }))
        .setUrlParams(
          Schema.Struct({
            state: DevJobListStateSchema,
            offset: Schema.optionalWith(Schema.NumberFromString, { default: () => 0 }),
            limit: Schema.optionalWith(Schema.NumberFromString, { default: () => 50 }),
          }),
        )
        .addSuccess(
          Schema.Struct({ jobs: Schema.Array(DevJobSummarySchema), total: Schema.Number }),
        )
        .addError(DevQueueNotFoundError)
        .addError(DevQueueOperationError),
    )
    .add(
      HttpApiEndpoint.get("getJob", "/dev/queues/:jobId/jobs/:id")
        .setPath(Schema.Struct({ jobId: Schema.String, id: Schema.String }))
        .addSuccess(DevJobDetailSchema)
        .addError(DevQueueNotFoundError)
        .addError(DevJobNotFoundError)
        .addError(DevQueueOperationError),
    )
    .add(
      HttpApiEndpoint.del("removeJob", "/dev/queues/:jobId/jobs/:id")
        .setPath(Schema.Struct({ jobId: Schema.String, id: Schema.String }))
        .addSuccess(Schema.Void)
        .addError(DevQueueNotFoundError)
        .addError(DevJobNotFoundError)
        .addError(DevJobActionBlockedError)
        .addError(DevQueueOperationError),
    )
    .add(
      HttpApiEndpoint.post("retryJob", "/dev/queues/:jobId/jobs/:id/retry")
        .setPath(Schema.Struct({ jobId: Schema.String, id: Schema.String }))
        .addSuccess(Schema.Void)
        .addError(DevQueueNotFoundError)
        .addError(DevJobNotFoundError)
        .addError(DevJobActionBlockedError)
        .addError(DevQueueOperationError),
    )
    .add(
      HttpApiEndpoint.post("setQueuePaused", "/dev/queues/:jobId/paused")
        .setPath(Schema.Struct({ jobId: Schema.String }))
        .setPayload(Schema.Struct({ paused: Schema.Boolean }))
        .addSuccess(Schema.Void)
        .addError(DevQueueNotFoundError)
        .addError(DevQueueOperationError),
    ),
);

export const DevCronRunSchema = Schema.Struct({
  id: Schema.String,
  state: Schema.Literal("completed", "failed"),
  finishedOn: Schema.Number,
  failedReason: Schema.OptionFromUndefinedOr(Schema.String),
});

export type DevCronRun = typeof DevCronRunSchema.Type;

export const DevCronSummarySchema = Schema.Struct({
  schedulerId: Schema.String,
  jobId: Schema.String,
  pattern: Schema.String,
  timeZone: Schema.String,
  nextRunAt: Schema.Number,
  hasScheduler: Schema.Boolean,
  lastRun: Schema.OptionFromUndefinedOr(DevCronRunSchema),
});

export type DevCronSummary = typeof DevCronSummarySchema.Type;

export const DevCronsApi = HttpApi.make("DevCronsApi").add(
  HttpApiGroup.make("DevCrons")
    .add(
      HttpApiEndpoint.get("listCrons", "/dev/crons")
        .addSuccess(Schema.Array(DevCronSummarySchema))
        .addError(DevCronOperationError),
    )
    .add(
      HttpApiEndpoint.post("runCron", "/dev/crons/:schedulerId/run")
        .setPath(Schema.Struct({ schedulerId: Schema.String }))
        .addSuccess(Schema.Struct({ id: Schema.String }))
        .addError(DevCronNotFoundError)
        .addError(DevCronOperationError),
    ),
);

export const DevPostsApi = HttpApi.make("DevPostsApi").add(
  HttpApiGroup.make("DevPosts").add(
    HttpApiEndpoint.post("createPost", "/dev/posts")
      .setPayload(
        Schema.Struct({
          teamId: Schema.String,
          authorMemberId: Schema.String,
          title: Schema.Trim.pipe(Schema.nonEmptyString()),
          body: Schema.Trim.pipe(Schema.nonEmptyString()),
        }),
      )
      .addSuccess(Schema.Struct({ id: Schema.String }))
      .addError(DevPostTargetNotFoundError)
      .addError(DevPostOperationError),
  ),
);
