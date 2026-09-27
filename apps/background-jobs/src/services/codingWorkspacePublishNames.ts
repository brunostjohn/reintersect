import { type FilePreviewKindOptions, filePreviewKind } from "@reintersect/effect/types";

const OOXML = "application/vnd.openxmlformats-officedocument";
const OPEN_DOCUMENT = "application/vnd.oasis.opendocument";

export const PUBLISHED_MIME_TYPES: Record<string, string> = {
  csv: "text/csv",
  docx: `${OOXML}.wordprocessingml.document`,
  dotx: `${OOXML}.wordprocessingml.template`,
  gif: "image/gif",
  gz: "application/gzip",
  htm: "text/html",
  html: "text/html",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  js: "text/javascript",
  json: "application/json",
  key: "application/vnd.apple.keynote",
  m4a: "audio/mp4",
  md: "text/markdown",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  numbers: "application/vnd.apple.numbers",
  odp: `${OPEN_DOCUMENT}.presentation`,
  ods: `${OPEN_DOCUMENT}.spreadsheet`,
  odt: `${OPEN_DOCUMENT}.text`,
  ogg: "audio/ogg",
  otf: "font/otf",
  pages: "application/vnd.apple.pages",
  pdf: "application/pdf",
  png: "image/png",
  potx: `${OOXML}.presentationml.template`,
  pptx: `${OOXML}.presentationml.presentation`,
  py: "text/x-python",
  svg: "image/svg+xml",
  tar: "application/x-tar",
  toml: "application/toml",
  ts: "application/typescript",
  ttf: "font/ttf",
  txt: "text/plain",
  wav: "audio/wav",
  webm: "video/webm",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  xlsx: `${OOXML}.spreadsheetml.sheet`,
  xml: "application/xml",
  yaml: "application/yaml",
  yml: "application/yaml",
  zip: "application/zip",
};

const DOCUMENT_KINDS = ["pdf", "text", "document", "spreadsheet", "presentation", "iwork"];

export const publishedMimeType = (path: string) =>
  PUBLISHED_MIME_TYPES[path.toLowerCase().split(".").at(-1) ?? ""] ?? "application/octet-stream";

const publishedFileName = (path: string) =>
  (path.split("/").at(-1) ?? "file")
    .normalize("NFKC")
    .replaceAll(/\p{Cc}/gu, "")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 180) || "file";

export const publishedFileNames = (paths: readonly string[]) =>
  paths.map((path, position) => {
    const fileName = publishedFileName(path);
    const collisionCount = paths
      .slice(0, position)
      .filter((priorPath) => publishedFileName(priorPath) === fileName).length;
    if (collisionCount === 0) return fileName;

    const dot = fileName.lastIndexOf(".");
    const suffix = ` (${collisionCount + 1})`;
    if (dot <= 0) return `${fileName.slice(0, 180 - suffix.length)}${suffix}`;

    const extension = fileName.slice(dot);
    return `${fileName.slice(0, 180 - suffix.length - extension.length)}${suffix}${extension}`;
  });

export const publishedMediaCategory = (file: FilePreviewKindOptions) => {
  if (file.mimeType.startsWith("image/")) return "image";
  if (file.mimeType.startsWith("audio/")) return "audio";
  if (file.mimeType.startsWith("video/")) return "video";
  if (DOCUMENT_KINDS.includes(filePreviewKind(file))) return "document";
  return "other";
};
