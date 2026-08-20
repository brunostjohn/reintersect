import { Schema } from "effect";

export class ComposioCreateSessionCause extends Schema.TaggedError<ComposioCreateSessionCause>()(
  "ComposioCreateSessionCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioSessionCause extends Schema.TaggedError<ComposioSessionCause>()(
  "ComposioSessionCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioToolsCause extends Schema.TaggedError<ComposioToolsCause>()(
  "ComposioToolsCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioToolkitsCause extends Schema.TaggedError<ComposioToolkitsCause>()(
  "ComposioToolkitsCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioConnectedAccountsCause extends Schema.TaggedError<ComposioConnectedAccountsCause>()(
  "ComposioConnectedAccountsCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioAuthConfigsCause extends Schema.TaggedError<ComposioAuthConfigsCause>()(
  "ComposioAuthConfigsCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export class ComposioTriggersCause extends Schema.TaggedError<ComposioTriggersCause>()(
  "ComposioTriggersCause",
  {
    message: Schema.String,
    operation: Schema.String,
    originalError: Schema.Option(Schema.Unknown),
  },
) {}

export const ComposioCause = Schema.Union(
  ComposioCreateSessionCause,
  ComposioSessionCause,
  ComposioToolsCause,
  ComposioToolkitsCause,
  ComposioConnectedAccountsCause,
  ComposioAuthConfigsCause,
  ComposioTriggersCause,
);
export type ComposioCause = Schema.Schema.Type<typeof ComposioCause>;
export type ComposioCauseType =
  | typeof ComposioCreateSessionCause
  | typeof ComposioSessionCause
  | typeof ComposioToolsCause
  | typeof ComposioToolkitsCause
  | typeof ComposioConnectedAccountsCause
  | typeof ComposioAuthConfigsCause
  | typeof ComposioTriggersCause;

export class ComposioError extends Schema.TaggedError<ComposioError>()("ComposioError", {
  cause: ComposioCause,
}) {}
