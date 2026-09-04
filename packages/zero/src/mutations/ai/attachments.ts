import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect } from "effect";

export const MAX_MESSAGE_ATTACHMENT_BYTES = 250 * 1024 * 1024;

const UNFINISHED_OBJECT_PREFIX = "unfinished/";

interface UpsertMessageAttachmentsOptions {
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
  readonly now: number;
}

export const upsertMessageAttachments = Effect.fn("ai.upsertMessageAttachments")(function* ({
  userMessageId,
  attachmentIds,
  now,
}: UpsertMessageAttachmentsOptions) {
  const tx = yield* TransactionService;

  yield* Effect.forEach(attachmentIds, (fileUploadId, position) =>
    tx.mutate.memberAgentConversationAttachment.upsert({
      id: fileUploadId,
      fileUploadId,
      userMessageId,
      assistantMessageId: null,
      position,
      createdAt: now,
    }),
  );
});

export interface MessageAttachmentFile {
  readonly id: string;
  readonly memberId: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly locationId: string | null;
  readonly uploadLocation: string | null;
  readonly agentAttachmentSource: string | null;
  readonly status: string;
  readonly objectUrl: string;
}

interface FinalizedAttachmentOptions {
  readonly file: MessageAttachmentFile;
  readonly memberId: string;
  readonly userMessageId: string;
}

export const isFinalizedAttachmentFor = ({
  file,
  memberId,
  userMessageId,
}: FinalizedAttachmentOptions) =>
  file.memberId === memberId &&
  file.uploadLocation === null &&
  file.agentAttachmentSource !== null &&
  file.locationId === userMessageId &&
  file.status === "Uploaded" &&
  !file.objectUrl.startsWith(UNFINISHED_OBJECT_PREFIX);

interface FinalizedAttachmentSetOptions {
  readonly files: readonly MessageAttachmentFile[];
  readonly attachmentIds: readonly string[];
  readonly memberId: string;
  readonly userMessageId: string;
}

export const areAttachmentsFinalizedFor = ({
  files,
  attachmentIds,
  memberId,
  userMessageId,
}: FinalizedAttachmentSetOptions) =>
  files.length === attachmentIds.length &&
  Array.every(files, (file) => isFinalizedAttachmentFor({ file, memberId, userMessageId })) &&
  Array.reduce(files, 0, (total, file) => total + file.fileSize) <= MAX_MESSAGE_ATTACHMENT_BYTES;

const mediaCategory = (mimeType: string) => {
  if (mimeType.startsWith("image/")) return "image" as const;
  if (mimeType.startsWith("audio/")) return "audio" as const;
  if (mimeType.startsWith("video/")) return "video" as const;
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) return "document" as const;
  return "other" as const;
};

const attachmentSource = (source: string | null) => {
  switch (source) {
    case "Drop":
      return "drop" as const;
    case "Clipboard":
      return "clipboard" as const;
    case "LongText":
      return "long_text" as const;
    case "Screenshot":
      return "screenshot" as const;
    default:
      return "picker" as const;
  }
};

interface MessageAttachmentAnalyticsOptions {
  readonly files: readonly MessageAttachmentFile[];
  readonly conversationId: string;
  readonly userMessageId: string;
}

export const messageAttachmentAnalytics = ({
  files,
  conversationId,
  userMessageId,
}: MessageAttachmentAnalyticsOptions) => {
  const categories = Array.map(files, (file) => mediaCategory(file.mimeType));

  return {
    conversation_id: conversationId,
    user_message_id: userMessageId,
    attachment_count: files.length,
    total_bytes: Array.reduce(files, 0, (total, file) => total + file.fileSize),
    sources: Array.dedupe(Array.map(files, (file) => attachmentSource(file.agentAttachmentSource))),
    image_count: Array.filter(categories, (category) => category === "image").length,
    document_count: Array.filter(categories, (category) => category === "document").length,
    audio_count: Array.filter(categories, (category) => category === "audio").length,
    video_count: Array.filter(categories, (category) => category === "video").length,
    other_count: Array.filter(categories, (category) => category === "other").length,
  };
};
