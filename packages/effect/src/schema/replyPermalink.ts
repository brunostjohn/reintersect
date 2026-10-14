export interface FormatReplyPermalinkHashOptions {
  replyId: string;
  parentReplyId?: string | null;
}

export interface ParentReplyPermalinkTarget {
  kind: "reply";
  replyId: string;
}

export interface SubreplyPermalinkTarget {
  kind: "subreply";
  parentReplyId: string;
  replyId: string;
}

export type ReplyPermalinkTarget = ParentReplyPermalinkTarget | SubreplyPermalinkTarget;

const REPLY_PREFIX = "#reply-";
const SUBREPLY_SEPARATOR = "-subreply-";
const ASSET_PREFIX = "#asset-";
const ASSET_SEPARATOR = "-asset-";
const ASSET_PAGE_PATTERN = /^(.+?)(?:-p([1-9]\d*))?$/u;

export const formatReplyPermalinkHash = ({
  replyId,
  parentReplyId,
}: FormatReplyPermalinkHashOptions) =>
  parentReplyId
    ? `${REPLY_PREFIX}${parentReplyId}${SUBREPLY_SEPARATOR}${replyId}`
    : `${REPLY_PREFIX}${replyId}`;

export const parseReplyPermalinkHash = (hash: string): ReplyPermalinkTarget | undefined => {
  if (!hash.startsWith(REPLY_PREFIX)) return;

  const replyValue = hash.slice(REPLY_PREFIX.length);
  const assetIndex = replyValue.indexOf(ASSET_SEPARATOR);
  const value = assetIndex === -1 ? replyValue : replyValue.slice(0, assetIndex);
  const separatorIndex = value.indexOf(SUBREPLY_SEPARATOR);

  if (separatorIndex === -1) {
    return value ? { kind: "reply", replyId: value } : undefined;
  }

  const parentReplyId = value.slice(0, separatorIndex);
  const replyId = value.slice(separatorIndex + SUBREPLY_SEPARATOR.length);

  if (!(parentReplyId && replyId)) return;

  return { kind: "subreply", parentReplyId, replyId };
};

const DECISION_PREFIX = "#decision-";

export const formatDecisionPermalinkHash = (decisionId: string) =>
  `${DECISION_PREFIX}${decisionId}`;

export const parseDecisionPermalinkHash = (hash: string) => {
  if (!hash.startsWith(DECISION_PREFIX)) return;

  const decisionId = hash.slice(DECISION_PREFIX.length);

  return decisionId || undefined;
};

export interface ConversationPermalinkTarget {
  kind: "conversation";
  postId: string;
}

export interface MessagePermalinkTarget {
  kind: "message";
  messageId: string;
}

export interface NotificationPermalinkTarget {
  kind: "notification";
  notificationId: string;
}

export interface AgentMessagePermalinkTarget {
  kind: "agentMessage";
  messageId: string;
}

export interface ChatMessagePermalinkTarget {
  kind: "chatMessage";
  messageId: string;
}

export interface AssetPermalinkTarget {
  kind: "asset";
  fileUploadId: string;
  page?: number;
  parentReplyId?: string;
  replyId?: string;
}

export type PermalinkTarget =
  | AssetPermalinkTarget
  | ReplyPermalinkTarget
  | ConversationPermalinkTarget
  | MessagePermalinkTarget
  | NotificationPermalinkTarget
  | AgentMessagePermalinkTarget
  | ChatMessagePermalinkTarget;

const CONVERSATION_PREFIX = "#conversation-";
const MESSAGE_PREFIX = "#message-";
const NOTIFICATION_PREFIX = "#notification-";
const AGENT_MESSAGE_PREFIX = "#agent-";
const CHAT_MESSAGE_PREFIX = "#chat-";

export const formatConversationPermalinkHash = (postId: string) =>
  `${CONVERSATION_PREFIX}${postId}`;

export const formatMessagePermalinkHash = (messageId: string) => `${MESSAGE_PREFIX}${messageId}`;

export const formatNotificationPermalinkHash = (notificationId: string) =>
  `${NOTIFICATION_PREFIX}${notificationId}`;

export const formatAgentMessagePermalinkHash = (messageId: string) =>
  `${AGENT_MESSAGE_PREFIX}${messageId}`;

export const formatChatMessagePermalinkHash = (messageId: string) =>
  `${CHAT_MESSAGE_PREFIX}${messageId}`;

export interface FormatAssetPermalinkHashOptions {
  fileUploadId: string;
  page?: number;
  parentReplyId?: string | null;
  replyId?: string | null;
}

export const formatAssetPermalinkHash = ({
  fileUploadId,
  page,
  parentReplyId,
  replyId,
}: FormatAssetPermalinkHashOptions) => {
  const target = page === undefined ? fileUploadId : `${fileUploadId}-p${page}`;

  return replyId
    ? `${formatReplyPermalinkHash({ parentReplyId, replyId })}${ASSET_SEPARATOR}${target}`
    : `${ASSET_PREFIX}${target}`;
};

const parseAssetTarget = (value: string) => {
  const match = ASSET_PAGE_PATTERN.exec(value);
  const fileUploadId = match?.[1];

  if (!fileUploadId) return;

  return match[2] === undefined
    ? { fileUploadId }
    : { fileUploadId, page: Number.parseInt(match[2], 10) };
};

export const parseAssetPermalinkHash = (hash: string): AssetPermalinkTarget | undefined => {
  if (hash.startsWith(ASSET_PREFIX)) {
    const asset = parseAssetTarget(hash.slice(ASSET_PREFIX.length));
    return asset ? { kind: "asset", ...asset } : undefined;
  }

  const assetIndex = hash.indexOf(ASSET_SEPARATOR);
  if (!hash.startsWith(REPLY_PREFIX) || assetIndex === -1) return;

  const reply = parseReplyPermalinkHash(hash);
  const asset = parseAssetTarget(hash.slice(assetIndex + ASSET_SEPARATOR.length));
  if (!(reply && asset)) return;

  return reply.kind === "subreply"
    ? { kind: "asset", ...asset, parentReplyId: reply.parentReplyId, replyId: reply.replyId }
    : { kind: "asset", ...asset, replyId: reply.replyId };
};

const ID_PERMALINKS: ReadonlyArray<readonly [string, (id: string) => PermalinkTarget]> = [
  [CONVERSATION_PREFIX, (postId) => ({ kind: "conversation", postId })],
  [MESSAGE_PREFIX, (messageId) => ({ kind: "message", messageId })],
  [NOTIFICATION_PREFIX, (notificationId) => ({ kind: "notification", notificationId })],
  [AGENT_MESSAGE_PREFIX, (messageId) => ({ kind: "agentMessage", messageId })],
  [CHAT_MESSAGE_PREFIX, (messageId) => ({ kind: "chatMessage", messageId })],
];

export const parsePermalinkHash = (hash: string): PermalinkTarget | undefined => {
  const asset = parseAssetPermalinkHash(hash);
  if (asset) return asset;

  const reply = parseReplyPermalinkHash(hash);
  if (reply) return reply;

  const match = ID_PERMALINKS.find(([candidate]) => hash.startsWith(candidate));
  if (!match) return undefined;

  const [prefix, target] = match;
  const id = hash.slice(prefix.length);

  return id ? target(id) : undefined;
};
