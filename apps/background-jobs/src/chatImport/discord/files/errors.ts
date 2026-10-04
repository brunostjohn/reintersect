import { Schema } from "effect";

export class DiscordFileUnavailableError extends Schema.TaggedError<DiscordFileUnavailableError>()(
  "DiscordFileUnavailableError",
  {
    sourceFileId: Schema.String,
    reason: Schema.Literal("expired", "notFound", "forbidden", "tooLarge"),
  },
) {}

export class DiscordFileTransferError extends Schema.TaggedError<DiscordFileTransferError>()(
  "DiscordFileTransferError",
  { sourceFileId: Schema.String, status: Schema.NullOr(Schema.Number) },
) {}

export class DiscordFileDownloadTimeoutError extends Schema.TaggedError<DiscordFileDownloadTimeoutError>()(
  "DiscordFileDownloadTimeoutError",
  { sourceFileId: Schema.String },
) {}
