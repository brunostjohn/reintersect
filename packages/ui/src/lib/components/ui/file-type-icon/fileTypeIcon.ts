import type { FileTypeCategory, FileTypeIconOptions } from "./types.ts";
import {
  type FilePreviewKind,
  filePreviewExtension,
  filePreviewKind,
} from "@reintersect/effect/types/filePreviewKind";
import { Array, HashMap, Option, pipe, String } from "effect";
import { CATEGORY_BY_EXTENSION, LABEL_BY_EXTENSION, UNLABELLED_FILE_NAMES } from "./extensions.ts";
import { CATEGORY_BY_MIME_PREFIX, CATEGORY_BY_MIME_TYPE } from "./mimeTypes.ts";
import { TONE_BY_CATEGORY } from "./tones.ts";

export const FILE_TYPE_LABEL_MAX_LENGTH = 4;

const CATEGORY_BY_PREVIEW_KIND: Readonly<Record<FilePreviewKind, FileTypeCategory>> = {
  image: "image",
  pdf: "pdf",
  text: "text",
  document: "document",
  spreadsheet: "spreadsheet",
  presentation: "presentation",
  audio: "audio",
  font: "font",
  iwork: "document",
  other: "generic",
};

const normalizedMimeType = (mimeType: string) =>
  pipe(mimeType, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase);

const categoryForExtension = (extension: string, previewKind: FilePreviewKind) =>
  pipe(
    HashMap.get(CATEGORY_BY_EXTENSION, extension),
    Option.filter(() => extension !== "key" || previewKind === "iwork"),
  );

const categoryForMimeType = (mimeType: string, previewKind: FilePreviewKind) =>
  pipe(
    HashMap.get(CATEGORY_BY_MIME_TYPE, mimeType),
    Option.orElse(() =>
      pipe(
        Array.findFirst(CATEGORY_BY_MIME_PREFIX, ([prefix]) => mimeType.startsWith(prefix)),
        Option.map(([, category]) => category),
      ),
    ),
    Option.getOrElse(() => CATEGORY_BY_PREVIEW_KIND[previewKind]),
  );

const labelForExtension = (extension: string) =>
  pipe(
    Option.some(extension),
    Option.filter((value) => value !== "" && !UNLABELLED_FILE_NAMES.includes(value)),
    Option.map((value) =>
      pipe(
        HashMap.get(LABEL_BY_EXTENSION, value),
        Option.getOrElse(() => value.toUpperCase().slice(0, FILE_TYPE_LABEL_MAX_LENGTH)),
      ),
    ),
  );

export const fileTypeIcon = ({ fileName, mimeType = "" }: FileTypeIconOptions) => {
  const extension = filePreviewExtension(fileName);
  const normalized = normalizedMimeType(mimeType);
  const previewKind = filePreviewKind({ fileName, mimeType: normalized });
  const category = pipe(
    categoryForExtension(extension, previewKind),
    Option.getOrElse(() => categoryForMimeType(normalized, previewKind)),
  );

  return { category, label: labelForExtension(extension), tone: TONE_BY_CATEGORY[category] };
};
