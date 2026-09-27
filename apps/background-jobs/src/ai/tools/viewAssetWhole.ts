import type { AccessibleAsset } from "#assets/accessibleAsset";
import { type FilePreviewKind, isDelimitedText } from "@reintersect/effect/types";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Effect, Match, Schema } from "effect";
import { isNativeTextAttachment } from "#ai/nativeAttachments";
import { MAX_NATIVE_TOOL_FILE_BYTES, nativeModality } from "#ai/nativeFileOutput";
import { withSafeToolFailure } from "#ai/tools/lib";
import {
  assetNote,
  nativeTooLargeNote,
  OfficeTextKind,
  officeTextView,
  pdfTextView,
} from "#ai/tools/viewAssetText";
import { readUploadBytes } from "#assets/readUploadBytes";

const textDecoder = new TextDecoder("utf-8", { fatal: false });

interface UnsupportedNoteOptions {
  readonly codingEnabled: boolean;
  readonly kind: FilePreviewKind;
  readonly modalityAccepted: boolean;
}

const unsupportedNote = ({ codingEnabled, kind, modalityAccepted }: UnsupportedNoteOptions) =>
  modalityAccepted
    ? nativeTooLargeNote(codingEnabled)
    : assetNote({
        codingEnabled,
        ...Match.value(kind).pipe(
          Match.when("image", () => ({
            summary: "This model cannot view images.",
            sandboxAction: "inspect the file in the sandbox",
          })),
          Match.when("text", () => ({
            summary: "This text file is too large to show inline.",
            sandboxAction: "read it in the sandbox",
          })),
          Match.orElse(() => ({
            summary: "This file type cannot be shown here.",
            sandboxAction: "inspect it in the sandbox",
          })),
        ),
      });

export interface NativeDeliveryOptions {
  readonly asset: AccessibleAsset;
  readonly inputModalities: ReadonlyArray<string>;
  readonly pageCount: number | null;
}

export const NATIVE_PDF_PAGES_MAX = 8;

export const canDeliverNatively = ({
  asset,
  inputModalities,
  pageCount,
}: NativeDeliveryOptions) => {
  const modality = nativeModality(asset.mimeType);
  const shortEnough = modality !== "pdf" || pageCount === null || pageCount <= NATIVE_PDF_PAGES_MAX;

  return (
    modality !== undefined &&
    inputModalities.includes(modality) &&
    asset.fileSize <= MAX_NATIVE_TOOL_FILE_BYTES &&
    shortEnough
  );
};

export interface WholeAssetViewOptions extends NativeDeliveryOptions {
  readonly codingEnabled: boolean;
  readonly kind: FilePreviewKind;
}

export const wholeAssetView = Effect.fn("ai.ViewAsset.view")(function* ({
  asset,
  codingEnabled,
  inputModalities,
  kind,
  pageCount,
}: WholeAssetViewOptions) {
  const modality = nativeModality(asset.mimeType);
  const modalityAccepted = modality !== undefined && inputModalities.includes(modality);

  if (canDeliverNatively({ asset, inputModalities, pageCount })) {
    return { delivery: "native" as const };
  }
  if (modality === "pdf") return yield* pdfTextView({ asset, codingEnabled });
  if (Schema.is(OfficeTextKind)(kind) && !isDelimitedText(asset)) {
    return yield* officeTextView({ asset, codingEnabled, kind });
  }
  if (isNativeTextAttachment(asset)) {
    const bytes = yield* withSafeToolFailure(readUploadBytes(asset));

    return {
      delivery: "text" as const,
      text: neutralizeSystemMetadataSentinel(textDecoder.decode(bytes)),
    };
  }

  return {
    delivery: "unsupported" as const,
    note: unsupportedNote({ codingEnabled, kind, modalityAccepted }),
  };
});
