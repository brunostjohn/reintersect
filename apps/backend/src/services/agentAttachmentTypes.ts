import type { Paid } from "#middleware/paid/definition";

export const MAX_MESSAGE_ATTACHMENT_BYTES = 250 * 1024 * 1024;

export const UNFINISHED_ATTACHMENT_PREFIX = "unfinished/";

export const AGENT_ATTACHMENT_SOURCES = [
  "picker",
  "drop",
  "clipboard",
  "long_text",
  "screenshot",
] as const;

export type AgentAttachmentSource = (typeof AGENT_ATTACHMENT_SOURCES)[number];

export const sourceFromWire = {
  picker: "Picker",
  drop: "Drop",
  clipboard: "Clipboard",
  long_text: "LongText",
  screenshot: "Screenshot",
} as const;

export const sourceToWire = {
  Picker: "picker",
  Drop: "drop",
  Clipboard: "clipboard",
  LongText: "long_text",
  Screenshot: "screenshot",
  Agent: "agent",
} as const;

interface AttachmentResponseFile {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly agentAttachmentSource: keyof typeof sourceToWire | null;
  readonly objectUrl: string;
  readonly status: string;
  readonly locationId: string | null;
}

export const mediaCategory = (mimeType: string) => {
  if (mimeType.startsWith("image/")) return "image" as const;
  if (mimeType.startsWith("audio/")) return "audio" as const;
  if (mimeType.startsWith("video/")) return "video" as const;
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) return "document" as const;
  return "other" as const;
};

export const safeFilename = (fileName: string) => {
  const leaf = fileName.normalize("NFKC").split(/[\\/]/).at(-1) ?? "attachment";
  const safe = leaf
    .replaceAll(/\p{Cc}/gu, "")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .trim();
  return (safe || "attachment").slice(0, 180);
};

export interface AttachmentKeyOptions {
  readonly orgId: string;
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly fileUploadId: string;
  readonly fileName: string;
}

export const conversationAttachmentPrefix = (
  options: Pick<AttachmentKeyOptions, "orgId" | "conversationId">,
) => `${options.orgId}/${options.conversationId}/`;

export const messageAttachmentPrefix = (
  options: Pick<AttachmentKeyOptions, "orgId" | "conversationId" | "userMessageId">,
) => `${conversationAttachmentPrefix(options)}${options.userMessageId}/`;

export const finalizedAttachmentKey = (options: AttachmentKeyOptions) =>
  `${messageAttachmentPrefix(options)}${options.fileUploadId}-${options.fileName}`;

export const unfinishedAttachmentKey = (options: AttachmentKeyOptions) =>
  `${UNFINISHED_ATTACHMENT_PREFIX}${finalizedAttachmentKey(options)}`;

export const attachmentKeyConversationId = (objectUrl: string) => {
  const key = objectUrl.startsWith(UNFINISHED_ATTACHMENT_PREFIX)
    ? objectUrl.slice(UNFINISHED_ATTACHMENT_PREFIX.length)
    : objectUrl;

  return key.split("/")[1] ?? "";
};

const attachmentStatus = (file: AttachmentResponseFile) => {
  if (!file.objectUrl.startsWith(UNFINISHED_ATTACHMENT_PREFIX)) return "finalized" as const;
  if (file.status === "Uploaded") return "uploaded" as const;
  return "pending" as const;
};

export const attachmentResponse = (file: AttachmentResponseFile) => ({
  id: file.id,
  userMessageId: file.locationId ?? file.id,
  fileName: file.fileName,
  mimeType: file.mimeType,
  fileSize: file.fileSize,
  source: sourceToWire[file.agentAttachmentSource ?? "Picker"],
  status: attachmentStatus(file),
});

export interface ReserveOptions {
  readonly actor: Paid;
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly source: AgentAttachmentSource;
}

export interface FinalizeOptions {
  readonly actor: Paid;
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
}
