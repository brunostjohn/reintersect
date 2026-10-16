import { Schema } from "effect";

export class CreateNameInvalidError extends Schema.TaggedError<CreateNameInvalidError>()(
  "CreateNameInvalidError",
  { projectName: Schema.String, reason: Schema.String },
) {}

export class CreateDirectoryNotEmptyError extends Schema.TaggedError<CreateDirectoryNotEmptyError>()(
  "CreateDirectoryNotEmptyError",
  { directory: Schema.String },
) {}

export class CreateSchemaNotApplicableError extends Schema.TaggedError<CreateSchemaNotApplicableError>()(
  "CreateSchemaNotApplicableError",
  { schema: Schema.String },
) {}

export class CreatePromptCancelledError extends Schema.TaggedError<CreatePromptCancelledError>()(
  "CreatePromptCancelledError",
  {},
) {}

export class CreateWriteFailedError extends Schema.TaggedError<CreateWriteFailedError>()(
  "CreateWriteFailedError",
  { path: Schema.String, detail: Schema.String },
) {}

export class CreateCommandUnavailableError extends Schema.TaggedError<CreateCommandUnavailableError>()(
  "CreateCommandUnavailableError",
  { command: Schema.String },
) {}

export class CreateCommandFailedError extends Schema.TaggedError<CreateCommandFailedError>()(
  "CreateCommandFailedError",
  { command: Schema.String, exitCode: Schema.Number, output: Schema.String },
) {}

export type CreateFailure =
  | CreateNameInvalidError
  | CreateDirectoryNotEmptyError
  | CreateSchemaNotApplicableError
  | CreatePromptCancelledError
  | CreateWriteFailedError
  | CreateCommandUnavailableError
  | CreateCommandFailedError;
