import type { MessageAttachment } from "./eventsToChatMessages";
import type { PendingAttachmentPreview } from "./pendingAttachmentPreviews.svelte";
import { m } from "@reintersect/copy/messages";
import { Array, Order } from "effect";

export interface MessageAttachmentView {
  readonly fileUploadId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly previewUrl?: string;
  readonly downloadable: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly blurhash?: string;
  readonly pageCount?: number;
  readonly renderedPageCount?: number;
  readonly animated?: boolean;
}

interface MessageAttachmentViewsOptions {
  readonly attachments: readonly MessageAttachment[];
  readonly pending: readonly PendingAttachmentPreview[];
  readonly exclude?: ReadonlySet<string>;
}

const byPosition = Order.mapInput(
  Order.number,
  (attachment: MessageAttachment) => attachment.position,
);

const persistedViews = (
  attachments: readonly MessageAttachment[],
  previewUrlById: ReadonlyMap<string, string | undefined>,
): MessageAttachmentView[] =>
  Array.sort(attachments, byPosition).flatMap(({ fileUpload }) =>
    fileUpload == null
      ? []
      : [
          {
            fileUploadId: fileUpload.id,
            fileName: fileUpload.fileName,
            mimeType: fileUpload.mimeType,
            fileSize: fileUpload.fileSize,
            previewUrl: previewUrlById.get(fileUpload.id),
            downloadable:
              fileUpload.objectUrl !== undefined && !fileUpload.objectUrl.startsWith("unfinished/"),
            width: fileUpload.width ?? undefined,
            height: fileUpload.height ?? undefined,
            blurhash: fileUpload.blurhash ?? undefined,
            pageCount: fileUpload.pageCount ?? undefined,
            renderedPageCount: fileUpload.renderedPageCount ?? undefined,
            animated: fileUpload.imageAnimated ?? undefined,
          },
        ],
  );

const pendingViews = (pending: readonly PendingAttachmentPreview[]): MessageAttachmentView[] =>
  pending.map((preview) => ({
    fileUploadId: preview.fileUploadId,
    fileName: preview.fileName,
    mimeType: preview.mimeType,
    fileSize: preview.fileSize,
    previewUrl: preview.previewUrl,
    downloadable: false,
  }));

export const messageAttachmentViews = ({
  attachments,
  pending,
  exclude,
}: MessageAttachmentViewsOptions) => {
  const previewUrlById = new Map(
    pending.map((preview) => [preview.fileUploadId, preview.previewUrl] as const),
  );
  const persisted = persistedViews(attachments, previewUrlById);
  const persistedIds = new Set(persisted.map(({ fileUploadId }) => fileUploadId));
  const views = [
    ...persisted,
    ...pendingViews(pending).filter(({ fileUploadId }) => !persistedIds.has(fileUploadId)),
  ];

  return exclude === undefined ? views : views.filter((view) => !exclude.has(view.fileUploadId));
};

export const isImageAttachmentView = (view: MessageAttachmentView) =>
  view.mimeType.startsWith("image/");

export const isVideoAttachmentView = (view: MessageAttachmentView) =>
  view.mimeType.startsWith("video/");

export const attachmentAspectRatio = ({ width, height }: MessageAttachmentView) =>
  width !== undefined && height !== undefined && width > 0 && height > 0
    ? `${width}:${height}`
    : undefined;

const KIB = 1024;
const MIB = KIB * KIB;

export const formatAttachmentSize = (bytes: number) => {
  if (bytes < KIB) return m.agents_attachment_size_bytes({ size: bytes });
  if (bytes < MIB) return m.agents_attachment_size_kb({ size: Math.round(bytes / KIB) });

  return m.agents_attachment_size_mb({ size: (bytes / MIB).toFixed(1) });
};

export const ATTACHMENT_DOWNLOAD_FAILED = m.agents_attachment_download_failed();

export const attachmentTypeLabel = (fileName: string, mimeType: string) => {
  const dot = fileName.lastIndexOf(".");
  const extension = dot > 0 ? fileName.slice(dot + 1) : "";
  const subtype = mimeType.split("/").at(1) ?? "";
  const label = extension || subtype;

  return label === "" ? "FILE" : label.toUpperCase();
};
