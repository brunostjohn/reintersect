import type { ArchiveFileRef } from "@reintersect/chat-import";
import type { SlackExportMessage } from "./schema.ts";
import type { SlackFileSkipReason } from "./types.ts";
import { Array, Option } from "effect";

export const extractFileRefs = (message: SlackExportMessage) =>
  Array.map(message.files ?? [], (file, position) => ({
    sourceFileId: file.id,
    position,
    name: file.name || file.title || file.id,
    mimetype: file.mimetype || "application/octet-stream",
    filetype: file.filetype ?? null,
    sizeBytes: file.size ?? 0,
    mode: file.mode ?? null,
    isExternal: Boolean(file.is_external) || file.mode === "external",
    downloadUrl: file.url_private_download ?? file.url_private ?? null,
    permalink: file.permalink ?? null,
  }));

interface SkipReasonOptions {
  readonly maxBytes: number;
}

export const skipReasonFor = (
  ref: ArchiveFileRef,
  { maxBytes }: SkipReasonOptions,
): Option.Option<SlackFileSkipReason> => {
  if (ref.mode === "tombstone") return Option.some("tombstone");
  if (ref.mode === "hidden_by_limit") return Option.some("hiddenByLimit");
  if (ref.isExternal) return Option.some("external");
  if (ref.sizeBytes > maxBytes) return Option.some("tooLarge");
  if (ref.downloadUrl === null) return Option.some("notFound");

  return Option.none();
};
