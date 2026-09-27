import { Array, Order, pipe } from "effect";

export interface Attachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
}

const UNITS = ["B", "KB", "MB", "GB"] as const;

const formatSize = (size: number) => {
  const exponent = Math.min(Math.floor(Math.log(size) / Math.log(1024)), UNITS.length - 1);
  const value = size / 1024 ** exponent;

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${UNITS[exponent]}`;
};

const bySize = Order.mapInput(Order.number, (attachment: Attachment) => attachment.size);

export const describeAttachments = (attachments: ReadonlyArray<Attachment>) =>
  pipe(
    attachments,
    Array.sort(Order.reverse(bySize)),
    Array.map((attachment) => ({
      title: attachment.fileName,
      subtitle: attachment.size > 0 ? formatSize(attachment.size) : "empty",
      isImage: attachment.mimeType.startsWith("image/"),
    })),
  );
