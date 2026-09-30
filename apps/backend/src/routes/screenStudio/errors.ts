import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class ScreenStudioShareNotFound extends Schema.TaggedError<ScreenStudioShareNotFound>()(
  "ScreenStudioShareNotFound",
  { shareId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ScreenStudioShareUnavailable extends Schema.TaggedError<ScreenStudioShareUnavailable>()(
  "ScreenStudioShareUnavailable",
  { shareId: Schema.String },
  HttpApiSchema.annotations({ status: 502 }),
) {}
