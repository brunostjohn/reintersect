import type { JSONContent } from "@tiptap/core";
import { Array, Option } from "effect";

export const MAX_CHAT_ATTACHMENTS = 20;

export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024;

export const MAX_CONCURRENT_UPLOADS = 3;

export type ChatAttachmentKind = "image" | "file" | "longText";

export type ChatAttachmentStatus = "queued" | "uploading" | "uploaded" | "failed";

export interface ChatAttachmentSource {
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly width?: number;
  readonly height?: number;
}

export interface ChatComposerAttachment extends ChatAttachmentSource {
  readonly localId: string;
  readonly kind: ChatAttachmentKind;
  readonly status: ChatAttachmentStatus;
  readonly excerpt?: string;
  readonly lineCount?: number;
  readonly preview?: string;
  readonly node?: JSONContent;
}

export const attachmentKindOf = (mimeType: string) =>
  mimeType.startsWith("image/") ? "image" : "file";

export const fitsSizeLimit = ({ fileSize }: ChatAttachmentSource) =>
  fileSize <= MAX_ATTACHMENT_BYTES;

export interface AcceptAttachmentsOptions {
  readonly incoming: ReadonlyArray<ChatAttachmentSource>;
  readonly existing: number;
}

export const acceptAttachments = ({ incoming, existing }: AcceptAttachmentsOptions) => {
  const [tooLarge, sized] = Array.partition(incoming, fitsSizeLimit);
  const accepted = sized.slice(0, Math.max(0, MAX_CHAT_ATTACHMENTS - existing));

  return { accepted, tooLarge: tooLarge.length, overLimit: sized.length - accepted.length };
};

export const uploadsToStart = (items: ReadonlyArray<ChatComposerAttachment>) => {
  const busy = items.filter(({ status }) => status === "uploading").length;

  return items
    .filter(({ status }) => status === "queued")
    .slice(0, Math.max(0, MAX_CONCURRENT_UPLOADS - busy));
};

export const attachmentsReady = (items: ReadonlyArray<ChatComposerAttachment>) =>
  items.every(({ status }) => status === "uploaded");

export const draftUploadNodes = (items: ReadonlyArray<ChatComposerAttachment>) =>
  Array.filterMap(items, ({ node }) => Option.fromNullable(node));
