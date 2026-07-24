import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class PushEndpointUnsupportedError extends Schema.TaggedError<PushEndpointUnsupportedError>(
  "PushEndpointUnsupportedError",
)(
  "PushEndpointUnsupportedError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 422 }),
) {}
