import type {
  FileNameMimeTypeAndSize,
  FilePreviewUrls,
  TextPreviewFormat,
} from "#lib/components/ui/file-preview/types.js";
import { filePreviewKind, isDelimitedText } from "@reintersect/effect/types/filePreviewKind";
import { Effect, Match, Option } from "effect";
import { TEXT_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
import { loadBytes } from "./byteCache.ts";
import { sniffText } from "./text.ts";

const SNIFFABLE_MIME_TYPES: ReadonlyArray<string> = ["", "application/octet-stream"];

const sniffedFiles = new Map<string, boolean>();

export const peekSniffedText = (urls: FilePreviewUrls) => sniffedFiles.get(urls.inline);

export const sniffFileIsText = (urls: FilePreviewUrls) =>
  loadBytes(urls, { maxBytes: TEXT_MAX_BYTES, truncate: true }).pipe(
    Effect.map(({ bytes }) => sniffText(bytes)),
    Effect.tap((isText) => Effect.sync(() => sniffedFiles.set(urls.inline, isText))),
    Effect.withSpan("filePreview.sniffText"),
  );

export const shouldSniff = (file: FileNameMimeTypeAndSize) =>
  filePreviewKind(file) === "other" &&
  SNIFFABLE_MIME_TYPES.includes(file.mimeType.trim().toLowerCase()) &&
  file.size <= TEXT_MAX_BYTES;

export const textPreviewFormat = (file: FileNameMimeTypeAndSize) =>
  Match.value(filePreviewKind(file)).pipe(
    Match.when("text", () => Option.some<TextPreviewFormat>("text")),
    Match.when("other", () =>
      Option.some<TextPreviewFormat>("text").pipe(Option.filter(() => shouldSniff(file))),
    ),
    Match.when("spreadsheet", () =>
      Option.some<TextPreviewFormat>("delimited").pipe(Option.filter(() => isDelimitedText(file))),
    ),
    Match.orElse(() => Option.none<TextPreviewFormat>()),
    Option.filter(() => file.size <= TEXT_MAX_BYTES),
  );
