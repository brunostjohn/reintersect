import { Schema } from "effect";

export class ChatImportNotFoundError extends Schema.TaggedError<ChatImportNotFoundError>()(
  "ChatImportNotFoundError",
  {},
) {}

export class ChatImportDisabledError extends Schema.TaggedError<ChatImportDisabledError>()(
  "ChatImportDisabledError",
  {},
) {}

export class ChatImportStateError extends Schema.TaggedError<ChatImportStateError>()(
  "ChatImportStateError",
  { expected: Schema.String },
) {}

export class SlackOAuthHandoffInvalidError extends Schema.TaggedError<SlackOAuthHandoffInvalidError>()(
  "SlackOAuthHandoffInvalidError",
  {},
) {}

export class ChatImportWorkspaceMismatchError extends Schema.TaggedError<ChatImportWorkspaceMismatchError>()(
  "ChatImportWorkspaceMismatchError",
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

export class SlackBotMissingError extends Schema.TaggedError<SlackBotMissingError>()(
  "SlackBotMissingError",
  {},
) {}

export const ChatImportError = Schema.Union(
  ChatImportNotFoundError,
  ChatImportDisabledError,
  ChatImportStateError,
  SlackOAuthHandoffInvalidError,
  ChatImportWorkspaceMismatchError,
  SlackExportPartTooLargeError,
  SlackExportPartLimitError,
  SlackExportUploadMissingError,
  SlackAnnouncementTooLongError,
  SlackBotMissingError,
);

export type ChatImportError = Schema.Schema.Type<typeof ChatImportError>;
