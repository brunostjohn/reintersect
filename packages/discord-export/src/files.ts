import type { ArchiveFileRef } from "@reintersect/chat-import";
import type { DiscordAttachment, DiscordFileSkipReason, DiscordMessage } from "./types.ts";
import { Array, Option, pipe } from "effect";

export const DISCORD_ARCHIVE_FILE_MODE = "archive";

const DEFAULT_MIMETYPE = "application/octet-stream";

const extensionOf = (filename: string) =>
  pipe(
    Option.fromNullable(/\.([A-Za-z0-9]{1,10})$/.exec(filename)),
    Option.map(([, extension]) => extension.toLowerCase()),
    Option.getOrNull,
  );

const fileRef = (attachment: DiscordAttachment, position: number): ArchiveFileRef => ({
  sourceFileId: attachment.id,
  position,
  name: attachment.filename,
  mimetype: attachment.contentType ?? DEFAULT_MIMETYPE,
  filetype: extensionOf(attachment.filename),
  sizeBytes: attachment.sizeBytes,
  mode: attachment.localPath === null ? null : DISCORD_ARCHIVE_FILE_MODE,
  isExternal: false,
  downloadUrl: attachment.localPath ?? attachment.url,
  permalink: null,
});

export const discordFileRefs = (message: DiscordMessage) =>
  Array.map(
    [...message.attachments, ...Array.flatMap(message.forwarded, (forward) => forward.attachments)],
    fileRef,
  );

interface SkipReasonOptions {
  readonly maxBytes: number;
}

export const discordFileSkipReason = (
  ref: ArchiveFileRef,
  { maxBytes }: SkipReasonOptions,
): Option.Option<DiscordFileSkipReason> => {
  if (ref.downloadUrl === null) return Option.some("notFound");
  if (ref.sizeBytes > maxBytes) return Option.some("tooLarge");

  return Option.none();
};
