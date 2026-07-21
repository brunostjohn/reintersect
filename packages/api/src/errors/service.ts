import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** An unexpected server failure occurred. */
export class ReintersectApiInternalServerError extends Schema.TaggedError<ReintersectApiInternalServerError>(
  "ReintersectApiInternalServerError",
)(
  "ReintersectApiInternalServerError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 500 }),
) {}

/** A required service is temporarily unavailable. */
export class ReintersectApiServiceUnavailableError extends Schema.TaggedError<ReintersectApiServiceUnavailableError>(
  "ReintersectApiServiceUnavailableError",
)(
  "ReintersectApiServiceUnavailableError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 503 }),
) {}
