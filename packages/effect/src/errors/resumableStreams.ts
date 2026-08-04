import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class ResumableStreamsCreateContextCause extends Schema.TaggedError<ResumableStreamsCreateContextCause>(
  "ResumableStreamsCreateContextCause",
)("ResumableStreamsCreateContextCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsHasExistingStreamCause extends Schema.TaggedError<ResumableStreamsHasExistingStreamCause>(
  "ResumableStreamsHasExistingStreamCause",
)("ResumableStreamsHasExistingStreamCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsGetStreamCause extends Schema.TaggedError<ResumableStreamsGetStreamCause>(
  "ResumableStreamsGetStreamCause",
)("ResumableStreamsGetStreamCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsCreateStreamCause extends Schema.TaggedError<ResumableStreamsCreateStreamCause>(
  "ResumableStreamsCreateStreamCause",
)("ResumableStreamsCreateStreamCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsOpaqueInStreamCause extends Schema.TaggedError<ResumableStreamsOpaqueInStreamCause>(
  "ResumableStreamsOpaqueInStreamCause",
)("ResumableStreamsOpaqueInStreamCause", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsParseError extends Schema.TaggedError<ResumableStreamsParseError>(
  "ResumableStreamsParseError",
)("ResumableStreamsParseError", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export class ResumableStreamsStringifyError extends Schema.TaggedError<ResumableStreamsStringifyError>(
  "ResumableStreamsStringifyError",
)("ResumableStreamsStringifyError", {
  message: Schema.String,
  originalError: Schema.Option(Schema.Unknown),
}) {}

export const ResumableStreamsCause = Schema.Union(
  ResumableStreamsCreateContextCause,
  ResumableStreamsHasExistingStreamCause,
  ResumableStreamsGetStreamCause,
  ResumableStreamsCreateStreamCause,
  ResumableStreamsOpaqueInStreamCause,
  ResumableStreamsParseError,
  ResumableStreamsStringifyError,
);
export type ResumableStreamsCause = Schema.Schema.Type<typeof ResumableStreamsCause>;

export class ResumableStreamsError extends Schema.TaggedError<ResumableStreamsError>(
  "ResumableStreamsError",
)(
  "ResumableStreamsError",
  {
    cause: ResumableStreamsCause,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}

export class ResumableStreamNotFoundError extends Schema.TaggedError<ResumableStreamNotFoundError>(
  "ResumableStreamNotFoundError",
)("ResumableStreamNotFoundError", {
  message: Schema.String,
}) {}

export class ResumableStreamsStreamAlreadyDoneError extends Schema.TaggedError<ResumableStreamsStreamAlreadyDoneError>(
  "ResumableStreamsStreamAlreadyDoneError",
)("ResumableStreamsStreamAlreadyDoneError", {
  message: Schema.String,
}) {}
