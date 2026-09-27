import type { ModelDetails } from "@reintersect/effect/schema";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { filePreviewKind, isDelimitedText } from "@reintersect/effect/types";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { videoAttachmentParts } from "#ai/videoAttachmentParts";
import { assetKind } from "#assets/assetDocument";
import { TEXT_ASSET_MAX_BYTES } from "#assets/limits";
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

export const isNativeTextAttachment = (file: NativeAttachmentFile) =>
  file.fileSize <= TEXT_ASSET_MAX_BYTES &&
  (filePreviewKind(file) === "text" || isDelimitedText(file));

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
  readonly codingEnabled: boolean;
}

export const nativeAttachmentParts = Effect.fn("ai.nativeAttachmentParts")(function* ({
  orgId,
  candidates,
  modelDetails,
  codingEnabled,
}: NativeAttachmentPartsOptions) {
  const s3 = yield* S3Service;

  const [nonVideos, videos] = Array.partition(
    candidates,
    ({ fileUpload }) => assetKind(fileUpload.mimeType) === "video",
  );
  const supportsImage = modelDetails?.inputModalities?.includes("image") === true;
  const supportsPdf = modelDetails?.inputModalities?.includes("pdf") === true;
  const supported = nonVideos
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
  const videoParts = yield* videoAttachmentParts({ videos, codingEnabled });

  return {
    selected: [...selected, ...videoParts.selected],
    parts: [...textParts, ...videoParts.parts, ...mediaParts],
    video: videoParts.video,
  };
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
  readonly video: { readonly transcriptCount: number; readonly pendingCount: number };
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
    video,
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
            video_transcript_count: video.transcriptCount,
            video_pending_count: video.pendingCount,
          })
          .pipe(Effect.ignore),
    });
  },
);
