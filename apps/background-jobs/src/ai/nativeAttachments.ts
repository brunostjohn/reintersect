import type { ModelDetails } from "@reintersect/effect/schema";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { assetKind, TEXT_ASSET_MAX_BYTES } from "#assets/assetDocument";
import { type ModelInputFile, readModelInputImage } from "#assets/modelInputImage";

const MAX_NATIVE_ATTACHMENT_COUNT = 20;
const MAX_NATIVE_ATTACHMENT_BYTES = 32 * 1024 * 1024;

const attachmentTextDecoder = new TextDecoder("utf-8", { fatal: false });

export interface NativeAttachmentFile extends ModelInputFile {
  readonly fileName: string;
}

export interface NativeAttachmentCandidate {
  readonly id: string;
  readonly position: number;
  readonly fileUpload: NativeAttachmentFile;
}

export const isNativeTextAttachment = ({ fileSize, mimeType }: NativeAttachmentFile) =>
  fileSize <= TEXT_ASSET_MAX_BYTES && assetKind(mimeType) === "text";

const nativeDocumentPart = (fileUpload: NativeAttachmentFile, bytes: Uint8Array) => {
  const { fileName, mimeType } = fileUpload;

  if (isNativeTextAttachment(fileUpload)) {
    return {
      type: "text" as const,
      text: `<attachment name="${fileName}" type="${mimeType}">\n${neutralizeSystemMetadataSentinel(attachmentTextDecoder.decode(bytes))}\n</attachment>`,
    };
  }

  return { type: "file" as const, data: bytes, mediaType: mimeType, filename: fileName };
};

interface NativeAttachmentPartsOptions {
  readonly orgId: string;
  readonly candidates: ReadonlyArray<NativeAttachmentCandidate>;
  readonly modelDetails: ModelDetails | undefined;
}

export const nativeAttachmentParts = Effect.fn("ai.nativeAttachmentParts")(function* ({
  orgId,
  candidates,
  modelDetails,
}: NativeAttachmentPartsOptions) {
  const s3 = yield* S3Service;

  const supportsImage = modelDetails?.inputModalities?.includes("image") === true;
  const supportsPdf = modelDetails?.inputModalities?.includes("pdf") === true;
  const supported = candidates
    .filter(
      ({ fileUpload }) =>
        (supportsImage && fileUpload.mimeType.startsWith("image/")) ||
        (supportsPdf && fileUpload.mimeType === "application/pdf") ||
        isNativeTextAttachment(fileUpload),
    )
    .slice(0, MAX_NATIVE_ATTACHMENT_COUNT);
  const runningBytes = Array.drop(
    Array.scan(supported, 0, (total, { fileUpload }) => total + fileUpload.fileSize),
    1,
  );
  const selected = Array.take(
    supported,
    Array.takeWhile(runningBytes, (total) => total <= MAX_NATIVE_ATTACHMENT_BYTES).length,
  );

  const parts = yield* Effect.forEach(selected, ({ fileUpload }) =>
    Effect.if(fileUpload.mimeType.startsWith("image/"), {
      onTrue: () =>
        readModelInputImage({ orgId, file: fileUpload }).pipe(
          Effect.map(({ bytes, mediaType }) => ({
            type: "image" as const,
            image: bytes,
            mediaType,
          })),
        ),
      onFalse: () =>
        s3
          .readAgentAttachment(fileUpload.objectUrl)
          .pipe(Effect.map((bytes) => nativeDocumentPart(fileUpload, bytes))),
    }),
  );
  const [mediaParts, textParts] = Array.partition(parts, ({ type }) => type === "text");

  return { selected, parts: [...textParts, ...mediaParts] };
});

interface CaptureNativeAttachmentsIncludedOptions {
  readonly user: { readonly memberId: string; readonly orgId: string; readonly userId: string };
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly modelProvider: string;
  readonly modelId: string;
  readonly candidates: ReadonlyArray<NativeAttachmentCandidate>;
  readonly attached: ReadonlyArray<NativeAttachmentCandidate>;
  readonly selectionAfterCompaction: boolean;
}

export const captureNativeAttachmentsIncluded = Effect.fn("ai.captureNativeAttachmentsIncluded")(
  function* ({
    user,
    conversationId,
    userMessageId,
    modelProvider,
    modelId,
    candidates,
    attached,
    selectionAfterCompaction,
  }: CaptureNativeAttachmentsIncludedOptions) {
    const analytics = yield* Effect.serviceOption(AnalyticsService);

    yield* Option.match(analytics, {
      onNone: () => Effect.void,
      onSome: (service) =>
        service
          .sessionFromCtx(user)
          .capture("agent_attachments_included_in_model_input", {
            conversation_id: conversationId,
            user_message_id: userMessageId,
            model_provider: modelProvider,
            model_id: modelId,
            native_image_count: attached.filter(({ fileUpload }) =>
              fileUpload.mimeType.startsWith("image/"),
            ).length,
            native_pdf_count: attached.filter(
              ({ fileUpload }) => fileUpload.mimeType === "application/pdf",
            ).length,
            native_text_count: attached.filter(({ fileUpload }) =>
              isNativeTextAttachment(fileUpload),
            ).length,
            omitted_count: candidates.length - attached.length,
            selection_after_compaction: selectionAfterCompaction,
          })
          .pipe(Effect.ignore),
    });
  },
);
