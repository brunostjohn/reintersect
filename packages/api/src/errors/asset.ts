import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "./common";

/** An uploaded asset name is invalid. */
export class ReintersectApiInvalidAssetNameError extends Schema.TaggedError<ReintersectApiInvalidAssetNameError>(
  "ReintersectApiInvalidAssetNameError",
)(
  "ReintersectApiInvalidAssetNameError",
  { ...commonErrorFields, name: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** An uploaded asset media type is invalid or unsupported. */
export class ReintersectApiInvalidAssetMimeTypeError extends Schema.TaggedError<ReintersectApiInvalidAssetMimeTypeError>(
  "ReintersectApiInvalidAssetMimeTypeError",
)(
  "ReintersectApiInvalidAssetMimeTypeError",
  { ...commonErrorFields, mimeType: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}

/** An uploaded asset contains no bytes. */
export class ReintersectApiEmptyAssetError extends Schema.TaggedError<ReintersectApiEmptyAssetError>(
  "ReintersectApiEmptyAssetError",
)("ReintersectApiEmptyAssetError", commonErrorFields, HttpApiSchema.annotations({ status: 422 })) {}

/** The server could not complete an asset upload. */
export class ReintersectApiUploadFailedError extends Schema.TaggedError<ReintersectApiUploadFailedError>(
  "ReintersectApiUploadFailedError",
)(
  "ReintersectApiUploadFailedError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 502 }),
) {}
