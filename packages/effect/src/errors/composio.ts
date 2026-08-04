import { Schema } from "effect";

export class ComposioCreateSessionCause extends Schema.TaggedError<ComposioCreateSessionCause>(
  "ComposioCreateSessionCause",
)("ComposioCreateSessionCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ComposioGetToolsCause extends Schema.TaggedError<ComposioGetToolsCause>(
  "ComposioGetToolsCause",
)("ComposioGetToolsCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const ComposioCause = Schema.Union(ComposioCreateSessionCause, ComposioGetToolsCause);
export type ComposioCause = Schema.Schema.Type<typeof ComposioCause>;
export type ComposioCauseType = typeof ComposioCreateSessionCause | typeof ComposioGetToolsCause;

export class ComposioError extends Schema.TaggedError<ComposioError>("ComposioError")(
  "ComposioError",
  {
    cause: ComposioCause,
  },
) {}
