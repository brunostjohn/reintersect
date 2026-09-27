import type { AccessibleAsset } from "#assets/accessibleAsset";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Effect, Match, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { DERIVATION_MAX_BYTES, OFFICE_DERIVATION_MAX_BYTES } from "#assets/limits";
import { extractOfficeText } from "#assets/officeText";
import { extractPdfText } from "#assets/pdfText";
import { readUploadBytes } from "#assets/readUploadBytes";

export const OfficeTextKind = Schema.Literal("document", "spreadsheet", "presentation");

interface AssetNoteOptions {
  readonly codingEnabled: boolean;
  readonly sandboxAction: string;
  readonly summary: string;
}

export const assetNote = ({ codingEnabled, sandboxAction, summary }: AssetNoteOptions) =>
  codingEnabled
    ? `${summary} Use DownloadAsset to ${sandboxAction}.`
    : `${summary} It cannot be inspected further in this conversation.`;

export const nativeTooLargeNote = (codingEnabled: boolean) =>
  assetNote({
    codingEnabled,
    sandboxAction: "put it in the sandbox and shrink it there",
    summary: "This file is larger than the 20 MB native input limit.",
  });

const unsupportedView = (codingEnabled: boolean) => (summary: string) => ({
  delivery: "unsupported" as const,
  note: assetNote({ codingEnabled, sandboxAction: "inspect it in the sandbox", summary }),
});

interface PdfTextViewOptions {
  readonly asset: AccessibleAsset;
  readonly codingEnabled: boolean;
}

export const pdfTextView = Effect.fn("ai.ViewAsset.pdfText")(function* ({
  asset,
  codingEnabled,
}: PdfTextViewOptions) {
  const unsupported = unsupportedView(codingEnabled);

  if (asset.fileSize > DERIVATION_MAX_BYTES) {
    return unsupported("This PDF is too large to read here.");
  }

  const bytes = yield* withSafeToolFailure(readUploadBytes(asset));

  return yield* extractPdfText(bytes).pipe(
    Effect.map(({ text }) => ({
      delivery: "text" as const,
      text: neutralizeSystemMetadataSentinel(text),
      note: assetNote({
        codingEnabled,
        sandboxAction: "inspect layout or figures",
        summary: "Extracted text only.",
      }),
    })),
    Effect.catchTags({
      PdfTextError: () => Effect.succeed(unsupported("The text of this PDF could not be read.")),
      AssetRuntimeUnavailableError: (error) => withSafeToolFailure(Effect.fail(error)),
    }),
  );
});

interface OfficeTextViewOptions {
  readonly asset: AccessibleAsset;
  readonly codingEnabled: boolean;
  readonly kind: typeof OfficeTextKind.Type;
}

export const officeTextView = Effect.fn("ai.ViewAsset.officeText")(function* ({
  asset,
  codingEnabled,
  kind,
}: OfficeTextViewOptions) {
  const unsupported = unsupportedView(codingEnabled);

  if (asset.fileSize > OFFICE_DERIVATION_MAX_BYTES) {
    return unsupported("This file is too large to read here.");
  }

  const bytes = yield* withSafeToolFailure(readUploadBytes(asset));

  return yield* extractOfficeText({
    bytes,
    fileName: asset.fileName,
    kind,
    mimeType: asset.mimeType,
  }).pipe(
    Effect.map(({ text }) => ({
      delivery: "text" as const,
      text: neutralizeSystemMetadataSentinel(text),
      note: assetNote({
        codingEnabled,
        sandboxAction: "inspect formatting or formulas",
        summary: "Extracted text only.",
      }),
    })),
    Effect.catchTag("OfficeTextError", ({ reason }) =>
      Effect.succeed(
        Match.value(reason).pipe(
          Match.when("unsupported_format", () =>
            unsupported("This file type cannot be shown here."),
          ),
          Match.orElse(() => unsupported("The text of this file could not be read.")),
        ),
      ),
    ),
  );
});
