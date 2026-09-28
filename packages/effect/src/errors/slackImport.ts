import { Schema } from "effect";

export class SlackImportNotFoundError extends Schema.TaggedError<SlackImportNotFoundError>()(
  "SlackImportNotFoundError",
  {},
) {}

export class SlackImportDisabledError extends Schema.TaggedError<SlackImportDisabledError>()(
  "SlackImportDisabledError",
  {},
) {}

export class SlackImportStateError extends Schema.TaggedError<SlackImportStateError>()(
  "SlackImportStateError",
  { expected: Schema.String },
) {}

export class SlackOAuthHandoffInvalidError extends Schema.TaggedError<SlackOAuthHandoffInvalidError>()(
  "SlackOAuthHandoffInvalidError",
  {},
) {}

export class SlackImportWorkspaceMismatchError extends Schema.TaggedError<SlackImportWorkspaceMismatchError>()(
  "SlackImportWorkspaceMismatchError",
  {},
) {}

export class SlackExportPartTooLargeError extends Schema.TaggedError<SlackExportPartTooLargeError>()(
  "SlackExportPartTooLargeError",
  { maxBytes: Schema.Number },
) {}

export class SlackExportPartLimitError extends Schema.TaggedError<SlackExportPartLimitError>()(
  "SlackExportPartLimitError",
  { maxParts: Schema.Number },
) {}

export class SlackExportUploadMissingError extends Schema.TaggedError<SlackExportUploadMissingError>()(
  "SlackExportUploadMissingError",
  {},
) {}

export class SlackAnnouncementTooLongError extends Schema.TaggedError<SlackAnnouncementTooLongError>()(
  "SlackAnnouncementTooLongError",
  {},
) {}

export const SlackImportError = Schema.Union(
  SlackImportNotFoundError,
  SlackImportDisabledError,
  SlackImportStateError,
  SlackOAuthHandoffInvalidError,
  SlackImportWorkspaceMismatchError,
  SlackExportPartTooLargeError,
  SlackExportPartLimitError,
  SlackExportUploadMissingError,
  SlackAnnouncementTooLongError,
);

export type SlackImportError = Schema.Schema.Type<typeof SlackImportError>;
