import type { JSONContent } from "@tiptap/core";
import type { StagedEntry, StagedEntryFile } from "./types";
import { Array, Option } from "effect";
import { withUploads } from "$lib/components/circleChat/composer/chatMessageContent";
import {
  NO_FILE_DETAILS,
  uploadNodeFor,
} from "$lib/components/circleChat/composer/chatUploadNodes";

export const stagedFileNode = (file: StagedEntryFile) => {
  if (file.node !== undefined) return Option.some(file.node);

  return Option.map(Option.fromNullable(file.uploadedId), (id) =>
    uploadNodeFor(
      file,
      { id, fileName: file.fileName, mimeType: file.mimeType, fileSize: file.fileSize },
      file.details ?? NO_FILE_DETAILS,
    ),
  );
};

export const publishedContent = ({ body, files }: Pick<StagedEntry, "body" | "files">) =>
  withUploads(body, Array.filterMap(files, stagedFileNode));

export const withFile =
  (localId: string, change: (file: StagedEntryFile) => StagedEntryFile) =>
  (entry: StagedEntry): StagedEntry => ({
    ...entry,
    files: Array.map(entry.files, (file) => (file.localId === localId ? change(file) : file)),
  });

const BLANK_LINE: JSONContent = { type: "paragraph" };

export const joinBodies = (first: JSONContent, second: JSONContent) => {
  const before = first.content ?? [];
  const after = second.content ?? [];
  const gap = Array.isNonEmptyReadonlyArray(before) && Array.isNonEmptyReadonlyArray(after);

  return { ...first, type: "doc", content: [...before, ...(gap ? [BLANK_LINE] : []), ...after] };
};
