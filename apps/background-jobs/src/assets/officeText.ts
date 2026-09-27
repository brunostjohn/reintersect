import type { ExtractedDocument } from "#assets/types";
import { filePreviewExtension, isDelimitedText } from "@reintersect/effect/types";
import { Effect, Match } from "effect";
import { delimitedText } from "#assets/delimitedText";
import { docxText } from "#assets/docxText";
import { odpText, odtText } from "#assets/odfText";
import { guardZip, type OfficeTextError, unsupportedFormat } from "#assets/officeError";
import { pptxText } from "#assets/pptxText";
import { capExtractedText, capParts } from "#assets/textCap";
import { workbookText } from "#assets/workbookText";

export interface ExtractOfficeTextOptions {
  readonly bytes: Uint8Array;
  readonly fileName: string;
  readonly kind: "document" | "presentation" | "spreadsheet";
  readonly mimeType: string;
}

type OfficeExtraction = Effect.Effect<ExtractedDocument, OfficeTextError>;

const guarded = (bytes: Uint8Array, extract: OfficeExtraction) =>
  Effect.zipRight(guardZip(bytes), extract);

const documentFormatText = (bytes: Uint8Array, extension: string): OfficeExtraction =>
  Match.value(extension).pipe(
    Match.when(Match.is("docx", "dotx"), () => guarded(bytes, docxText(bytes))),
    Match.when("odt", () => guarded(bytes, odtText(bytes))),
    Match.orElse(() => unsupportedFormat),
  );

const spreadsheetFormatText = (
  options: ExtractOfficeTextOptions,
  extension: string,
): OfficeExtraction =>
  Effect.if(isDelimitedText(options), {
    onTrue: () =>
      Effect.succeed(
        delimitedText({
          bytes: options.bytes,
          label: options.fileName,
          tabSeparated:
            extension === "tsv" || options.mimeType.startsWith("text/tab-separated-values"),
        }),
      ),
    onFalse: () =>
      Match.value(extension).pipe(
        Match.when(Match.is("xlsx", "xlsm", "ods"), () =>
          guarded(options.bytes, workbookText(options.bytes, extension)),
        ),
        Match.when("xls", () => workbookText(options.bytes, extension)),
        Match.orElse(() => unsupportedFormat),
      ),
  });

const presentationFormatText = (bytes: Uint8Array, extension: string): OfficeExtraction =>
  Match.value(extension).pipe(
    Match.when(Match.is("pptx", "potx", "ppsx"), () => guarded(bytes, pptxText(bytes))),
    Match.when("odp", () => guarded(bytes, odpText(bytes))),
    Match.orElse(() => unsupportedFormat),
  );

export const extractOfficeText = Effect.fn("assets.extractOfficeText")(function* (
  options: ExtractOfficeTextOptions,
) {
  const extension = filePreviewExtension(options.fileName);

  yield* Effect.annotateCurrentSpan({
    "asset.kind": options.kind,
    "asset.bytes": options.bytes.byteLength,
  });
  const raw = yield* Match.value(options.kind).pipe(
    Match.when("document", () => documentFormatText(options.bytes, extension)),
    Match.when("spreadsheet", () => spreadsheetFormatText(options, extension)),
    Match.when("presentation", () => presentationFormatText(options.bytes, extension)),
    Match.exhaustive,
  );
  const text = capExtractedText(raw.text);
  const parts = capParts(raw.parts);

  yield* Effect.annotateCurrentSpan({
    "asset.text_length": text.length,
    "asset.parts": parts.length,
  });

  return { text, parts };
});
