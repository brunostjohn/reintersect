import type { ModelDetails } from "@reintersect/effect/schema";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";

const MAX_NATIVE_ATTACHMENT_COUNT = 20;
const MAX_NATIVE_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const MAX_NATIVE_TEXT_ATTACHMENT_BYTES = 256 * 1024;

const NATIVE_TEXT_MIME_TYPES: ReadonlyArray<string> = [
  "application/json",
  "application/xml",
  "application/x-yaml",
  "application/yaml",
  "application/toml",
  "application/javascript",
  "application/typescript",
  "application/x-sh",
];

const attachmentTextDecoder = new TextDecoder("utf-8", { fatal: false });

export interface NativeAttachmentFile {
  readonly fileName: string;
  readonly fileSize: number;
  readonly mimeType: string;
  readonly objectUrl: string;
}

export interface NativeAttachmentCandidate {
  readonly id: string;
  readonly position: number;
  readonly fileUpload: NativeAttachmentFile;
}

const isNativeTextAttachment = ({ fileSize, mimeType }: NativeAttachmentFile) =>
  fileSize <= MAX_NATIVE_TEXT_ATTACHMENT_BYTES &&
  (mimeType.startsWith("text/") || NATIVE_TEXT_MIME_TYPES.includes(mimeType));

const nativeAttachmentPart = (fileUpload: NativeAttachmentFile, bytes: Uint8Array) => {
  const { fileName, mimeType } = fileUpload;

  if (isNativeTextAttachment(fileUpload)) {
    return {
      type: "text" as const,
      text: `<attachment name="${fileName}" type="${mimeType}">\n${neutralizeSystemMetadataSentinel(attachmentTextDecoder.decode(bytes))}\n</attachment>`,
    };
  }

  return mimeType === "application/pdf"
    ? { type: "file" as const, data: bytes, mediaType: mimeType, filename: fileName }
    : { type: "image" as const, image: bytes, mediaType: mimeType };
};

interface NativeAttachmentPartsOptions {
  readonly candidates: ReadonlyArray<NativeAttachmentCandidate>;
  readonly modelDetails: ModelDetails | undefined;
}

export const nativeAttachmentParts = Effect.fn("ai.nativeAttachmentParts")(function* ({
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
    s3
      .readAgentAttachment(fileUpload.objectUrl)
      .pipe(Effect.map((bytes) => nativeAttachmentPart(fileUpload, bytes))),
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
