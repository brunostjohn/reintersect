import { createHash } from "node:crypto";

interface ArchiveMessageIdOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
}

export const archiveMessageId = ({
  importId,
  sourceChannelId,
  sourceMessageId,
}: ArchiveMessageIdOptions) =>
  `sam_${createHash("sha256").update(`${importId}/${sourceChannelId}/${sourceMessageId}`).digest("hex")}`;
