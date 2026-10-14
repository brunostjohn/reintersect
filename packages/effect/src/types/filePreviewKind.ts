import { Array, HashMap, Match, Option, pipe, Record, Schema, String } from "effect";

export const FilePreviewKind = Schema.Literal(
  "image",
  "pdf",
  "text",
  "document",
  "spreadsheet",
  "presentation",
  "audio",
  "font",
  "iwork",
  "other",
);

export type FilePreviewKind = typeof FilePreviewKind.Type;

export interface FilePreviewKindOptions {
  readonly fileName: string;
  readonly mimeType: string;
}

const EXTENSIONS_BY_KIND: Record.ReadonlyRecord<
  Exclude<FilePreviewKind, "other">,
  ReadonlyArray<string>
> = {
  image: ["png jpg jpeg gif webp avif heic heif bmp tif tiff svg ico"],
  pdf: ["pdf"],
  document: ["docx dotx doc odt rtf"],
  spreadsheet: ["xlsx xlsm xlsb xls ods csv tsv"],
  presentation: ["pptx potx ppsx ppt odp"],
  audio: ["mp3 wav m4a aac ogg oga flac opus weba"],
  font: ["ttf otf woff woff2 ttc"],
  iwork: ["pages numbers key"],
  text: [
    "txt md markdown json jsonc yaml yml toml xml html htm css",
    "js mjs cjs ts tsx jsx svelte py rb go rs java kt swift c h cpp hpp cs php",
    "sh bash zsh sql log ini cfg conf env graphql dockerfile makefile",
  ],
};

export const FILE_PREVIEW_EXTENSIONS = Record.map(EXTENSIONS_BY_KIND, (groups) =>
  Array.flatMap(groups, String.split(" ")),
);

const KIND_BY_EXTENSION = HashMap.fromIterable(
  Array.flatMap(Record.toEntries(FILE_PREVIEW_EXTENSIONS), ([kind, extensions]) =>
    Array.map(extensions, (extension) => [extension, kind] as const),
  ),
);

export const TEXT_MIME_TYPES: ReadonlyArray<string> = [
  "application/json",
  "application/xml",
  "application/x-yaml",
  "application/yaml",
  "application/toml",
  "application/javascript",
  "application/typescript",
  "application/x-sh",
];

export const DOCUMENT_MIME_TYPES: ReadonlyArray<string> = [
  "application/msword",
  "application/vnd.oasis.opendocument.text",
];

export const SPREADSHEET_MIME_TYPES: ReadonlyArray<string> = [
  "application/vnd.ms-excel",
  "application/vnd.oasis.opendocument.spreadsheet",
  "text/csv",
  "text/tab-separated-values",
];

export const PRESENTATION_MIME_TYPES: ReadonlyArray<string> = [
  "application/vnd.ms-powerpoint",
  "application/vnd.oasis.opendocument.presentation",
];

const DELIMITED_EXTENSIONS: ReadonlyArray<string> = ["csv", "tsv"];

const DELIMITED_MIME_TYPES: ReadonlyArray<string> = ["text/csv", "text/tab-separated-values"];

export const OOXML_PREFIX = "application/vnd.openxmlformats-officedocument.";

export const EXTENSIONLESS_TEXT_NAMES: ReadonlyArray<string> = ["dockerfile", "makefile"];

const normalizedMimeType = (mimeType: string) =>
  pipe(mimeType, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase);

export const filePreviewExtension = (fileName: string) => {
  const baseName = pipe(fileName, String.split(/[/\\]/), Array.lastNonEmpty, String.toLowerCase);
  const dotIndex = baseName.lastIndexOf(".");

  if (EXTENSIONLESS_TEXT_NAMES.includes(baseName)) return baseName;
  if (dotIndex === -1) return "";

  return baseName.slice(dotIndex + 1);
};

const kindForExtension = (extension: string, mimeType: string) =>
  pipe(
    HashMap.get(KIND_BY_EXTENSION, extension),
    Option.filter(() => !(extension === "key" && mimeType.startsWith("text/"))),
  );

const kindForMimeType = (mimeType: string) =>
  Match.value(mimeType).pipe(
    Match.when(String.startsWith("image/"), (): FilePreviewKind => "image"),
    Match.when("application/pdf", (): FilePreviewKind => "pdf"),
    Match.when(String.startsWith("audio/"), (): FilePreviewKind => "audio"),
    Match.when(
      (value) =>
        value.startsWith("font/") ||
        value.startsWith("application/font-") ||
        value.startsWith("application/x-font-"),
      (): FilePreviewKind => "font",
    ),
    Match.when(
      (value) =>
        value.startsWith(`${OOXML_PREFIX}wordprocessingml.`) || DOCUMENT_MIME_TYPES.includes(value),
      (): FilePreviewKind => "document",
    ),
    Match.when(
      (value) =>
        value.startsWith(`${OOXML_PREFIX}spreadsheetml.`) || SPREADSHEET_MIME_TYPES.includes(value),
      (): FilePreviewKind => "spreadsheet",
    ),
    Match.when(
      (value) =>
        value.startsWith(`${OOXML_PREFIX}presentationml.`) ||
        PRESENTATION_MIME_TYPES.includes(value),
      (): FilePreviewKind => "presentation",
    ),
    Match.when(String.startsWith("application/vnd.apple."), (): FilePreviewKind => "iwork"),
    Match.when(
      (value) => value.startsWith("text/") || TEXT_MIME_TYPES.includes(value),
      (): FilePreviewKind => "text",
    ),
    Match.orElse((): FilePreviewKind => "other"),
  );

export const filePreviewKind = (file: FilePreviewKindOptions) => {
  const mimeType = normalizedMimeType(file.mimeType);

  return pipe(
    kindForExtension(filePreviewExtension(file.fileName), mimeType),
    Option.getOrElse(() => kindForMimeType(mimeType)),
  );
};

export const isDelimitedText = (file: FilePreviewKindOptions) =>
  DELIMITED_EXTENSIONS.includes(filePreviewExtension(file.fileName)) ||
  DELIMITED_MIME_TYPES.includes(normalizedMimeType(file.mimeType));
