import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

export const REINTERSECT_API_UNKNOWN_ERROR_MESSAGE =
  "Reintersect returned an unrecognized API error.";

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

/** The server returned an error that this SDK version does not recognize. */
export class ReintersectApiUnknownError extends Schema.TaggedError<ReintersectApiUnknownError>(
  "ReintersectApiUnknownError",
)(
  "ReintersectApiUnknownError",
  {
    message: Schema.Literal(REINTERSECT_API_UNKNOWN_ERROR_MESSAGE),
    path: Schema.Data(Schema.Tuple()),
    status: Schema.JsonNumber.pipe(Schema.int(), Schema.between(100, 599)),
  },
  HttpApiSchema.annotations({ status: 500 }),
) {}
