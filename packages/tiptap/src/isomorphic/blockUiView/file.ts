import { Option, pipe, Record, String } from "effect";

export interface FileTypeTagOptions {
  readonly name: string;
  readonly mimeType?: string | undefined;
}

export const FILE_TYPE_TAGS: { readonly [mime: string]: string } = {
  "application/pdf": "PDF",
  "application/zip": "ZIP",
  "text/csv": "CSV",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/gif": "GIF",
  "image/svg+xml": "SVG",
  "application/json": "JSON",
  "text/plain": "TXT",
  "text/markdown": "MD",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "video/mp4": "MP4",
  "video/quicktime": "MOV",
  "audio/mpeg": "MP3",
};

const EXTENSION_TAGS: { readonly [extension: string]: string } = {
  pdf: "PDF",
  zip: "ZIP",
  csv: "CSV",
  png: "PNG",
  jpg: "JPG",
  jpeg: "JPG",
  gif: "GIF",
  svg: "SVG",
  json: "JSON",
  txt: "TXT",
  md: "MD",
  markdown: "MD",
  docx: "DOCX",
  xlsx: "XLSX",
  pptx: "PPTX",
  mp4: "MP4",
  mov: "MOV",
  mp3: "MP3",
};

const extensionOf = (name: string) =>
  pipe(
    Option.liftPredicate(name.lastIndexOf("."), (dot) => dot >= 0),
    Option.map((dot) => String.toLowerCase(name.slice(dot + 1))),
  );

export const fileTypeTag = ({ name, mimeType }: FileTypeTagOptions) =>
  pipe(
    Option.fromNullable(mimeType),
    Option.flatMap((mime) => Record.get(FILE_TYPE_TAGS, String.toLowerCase(mime))),
    Option.orElse(() =>
      Option.flatMap(extensionOf(name), (extension) => Record.get(EXTENSION_TAGS, extension)),
    ),
    Option.getOrUndefined,
  );
