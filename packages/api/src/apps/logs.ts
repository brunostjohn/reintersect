import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import { ReintersectApiInvalidRequestError } from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectDateSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppNotFoundError } from "./errors";
import { ReintersectAppIdSchema } from "./primitives";

export const REINTERSECT_APP_LOGS_MAX = 200;

export const ReintersectAppLogsUrlParamsSchema = Schema.Struct({
  limit: Schema.optional(
    Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, REINTERSECT_APP_LOGS_MAX)),
  ),
  after: Schema.optional(ReintersectDateSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppLogLineSchema = Schema.Struct({
  level: Schema.String,
  message: Schema.String,
  timestamp: ReintersectDateSchema,
});

export const ReintersectAppLogExceptionSchema = Schema.Struct({
  name: Schema.String,
  message: Schema.String,
  timestamp: ReintersectDateSchema,
});

export const ReintersectAppLogEntrySchema = Schema.Struct({
  deliveryId: Schema.NullOr(Schema.String),
  installId: Schema.NullOr(Schema.String),
  versionId: Schema.String,
  outcome: Schema.String,
  receivedAt: ReintersectDateSchema,
  cpuTimeMs: Schema.Number,
  wallTimeMs: Schema.Number,
  truncated: Schema.Boolean,
  droppedLogs: Schema.Int,
  logs: Schema.Array(ReintersectAppLogLineSchema),
  exceptions: Schema.Array(ReintersectAppLogExceptionSchema),
});

export const ReintersectAppLogPageSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppLogEntrySchema),
});

export class ReintersectAppNotHostedError extends Schema.TaggedError<ReintersectAppNotHostedError>()(
  "ReintersectAppNotHostedError",
  { ...commonErrorFields, appId: ReintersectAppIdSchema },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export const ReintersectAppLogsListError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
  ReintersectAppNotFoundError,
  ReintersectAppNotHostedError,
);
