import type { FileNameAndMimeType } from "./types.ts";
import { filePreviewExtension } from "@reintersect/effect/types/filePreviewKind";
import { Array, Match, pipe, String } from "effect";

const OOXML_PREFIX = "application/vnd.openxmlformats-officedocument.";

const OPENDOCUMENT_PREFIX = "application/vnd.oasis.opendocument.";

const normalizedMimeType = (mimeType: string) =>
  pipe(mimeType, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase);

const fileTraits = ({ fileName, mimeType }: FileNameAndMimeType) => ({
  extension: filePreviewExtension(fileName),
  mimeType: normalizedMimeType(mimeType),
});

export const documentFormat = (file: FileNameAndMimeType) => {
  const { extension, mimeType } = fileTraits(file);

  if (["doc", "rtf"].includes(extension)) return "unsupported";
  if (["docx", "dotx"].includes(extension)) return "docx";
  if (extension === "odt") return "odt";

  return Match.value(mimeType).pipe(
    Match.when(String.startsWith(`${OOXML_PREFIX}wordprocessingml.`), () => "docx" as const),
    Match.when(`${OPENDOCUMENT_PREFIX}text`, () => "odt" as const),
    Match.orElse(() => "unsupported" as const),
  );
};

export const spreadsheetFormat = (file: FileNameAndMimeType) => {
  const { extension, mimeType } = fileTraits(file);

  if (extension === "ods" || mimeType === `${OPENDOCUMENT_PREFIX}spreadsheet`) return "ods";

  return "sheetjs";
};

export const presentationFormat = (file: FileNameAndMimeType) => {
  const { extension, mimeType } = fileTraits(file);

  if (["ppt", "odp"].includes(extension)) return "unsupported";
  if (["pptx", "potx", "ppsx"].includes(extension)) return "pptx";
  if (mimeType.startsWith(`${OOXML_PREFIX}presentationml.`)) return "pptx";

  return "unsupported";
};
