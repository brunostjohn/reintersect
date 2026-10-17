import { Array, String } from "effect";

export const LONG_TEXT_ATTACHMENT_MIN_CHARS = 20_000;

const EXCERPT_MAX_CHARS = 120;
const PREVIEW_MAX_CHARS = 6 * 1024;
const PREVIEW_MAX_LINES = 60;
const PREVIEW_MAX_LINE_CHARS = 1000;

export interface UploadedFile {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
}

export interface FileDetails {
  readonly pages: number | null;
  readonly preview: string | null;
}

export const NO_FILE_DETAILS: FileDetails = { pages: null, preview: null };

export const imageUploadNode = ({ id, fileName }: UploadedFile) => ({
  type: "image",
  attrs: { id, src: id, title: fileName, alt: fileName },
});

export const fileUploadNode = (
  { id, fileName, mimeType, fileSize }: UploadedFile,
  { pages, preview }: FileDetails,
) => ({
  type: "file",
  attrs: { id, title: fileName, type: mimeType, size: fileSize, pages, preview },
});

export const isLongText = (text: string) => text.length >= LONG_TEXT_ATTACHMENT_MIN_CHARS;

export const summarizeLongText = (text: string) => {
  const lines = String.split(text, /\r?\n/);
  const firstLine = lines.map(String.trim).find(String.isNonEmpty) ?? "";

  return {
    excerpt:
      firstLine.length > EXCERPT_MAX_CHARS
        ? `${firstLine.slice(0, EXCERPT_MAX_CHARS)}…`
        : firstLine,
    lineCount: lines.length,
  };
};

export const longTextPreview = (text: string) =>
  Array.take(String.split(text, /\r?\n/), PREVIEW_MAX_LINES)
    .map((line) => line.slice(0, PREVIEW_MAX_LINE_CHARS))
    .join("\n")
    .slice(0, PREVIEW_MAX_CHARS);
