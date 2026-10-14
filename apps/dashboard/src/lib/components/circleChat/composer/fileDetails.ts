import {
  countPdfPages,
  filePreviewKind,
  textPreviewFormat,
  textPreviewPrefix,
} from "@reintersect/ui/file-preview";
import { Effect, Option } from "effect";

const DETAILS_TIMEOUT = "10 seconds";

const fileBytes = (file: File) =>
  Effect.tryPromise(() => file.arrayBuffer()).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const pdfPages = (file: File) =>
  fileBytes(file).pipe(
    Effect.flatMap(countPdfPages),
    Effect.when(() => filePreviewKind({ fileName: file.name, mimeType: file.type }) === "pdf"),
    Effect.timeout(DETAILS_TIMEOUT),
    Effect.option,
    Effect.map(Option.flatten),
  );

const textPreview = (file: File) =>
  Effect.gen(function* () {
    const format = yield* textPreviewFormat({
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    });
    const bytes = yield* fileBytes(file);
    const preview = yield* textPreviewPrefix(bytes, { delimited: format === "delimited" });

    return preview.text;
  }).pipe(Effect.timeout(DETAILS_TIMEOUT), Effect.option);

export const readFileDetails = (file: File) =>
  Effect.all({ pages: pdfPages(file), preview: textPreview(file) }, { concurrency: 2 }).pipe(
    Effect.map(({ pages, preview }) => ({
      pages: Option.getOrNull(pages),
      preview: Option.getOrNull(preview),
    })),
    Effect.withSpan("circleChat.composer.readFileDetails"),
  );
