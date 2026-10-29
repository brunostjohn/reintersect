import { Schema } from "effect";

export class HomeBriefEvalError extends Schema.TaggedError<HomeBriefEvalError>()(
  "HomeBriefEvalError",
  { message: Schema.String },
) {}
