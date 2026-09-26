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

export const formatReplyPermalinkHash = ({
  replyId,
  parentReplyId,
}: FormatReplyPermalinkHashOptions) =>
  parentReplyId
    ? `${REPLY_PREFIX}${parentReplyId}${SUBREPLY_SEPARATOR}${replyId}`
    : `${REPLY_PREFIX}${replyId}`;

export const parseReplyPermalinkHash = (hash: string): ReplyPermalinkTarget | undefined => {
  if (!hash.startsWith(REPLY_PREFIX)) return;

  const value = hash.slice(REPLY_PREFIX.length);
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

export type PermalinkTarget =
  | ReplyPermalinkTarget
  | ConversationPermalinkTarget
  | MessagePermalinkTarget
  | NotificationPermalinkTarget
  | AgentMessagePermalinkTarget;

const CONVERSATION_PREFIX = "#conversation-";
const MESSAGE_PREFIX = "#message-";
const NOTIFICATION_PREFIX = "#notification-";
const AGENT_MESSAGE_PREFIX = "#agent-";

export const formatConversationPermalinkHash = (postId: string) =>
  `${CONVERSATION_PREFIX}${postId}`;

export const formatMessagePermalinkHash = (messageId: string) => `${MESSAGE_PREFIX}${messageId}`;

export const formatNotificationPermalinkHash = (notificationId: string) =>
  `${NOTIFICATION_PREFIX}${notificationId}`;

export const formatAgentMessagePermalinkHash = (messageId: string) =>
  `${AGENT_MESSAGE_PREFIX}${messageId}`;

export const parsePermalinkHash = (hash: string): PermalinkTarget | undefined => {
  const reply = parseReplyPermalinkHash(hash);
  if (reply) return reply;

  if (hash.startsWith(CONVERSATION_PREFIX)) {
    const postId = hash.slice(CONVERSATION_PREFIX.length);
    return postId ? { kind: "conversation", postId } : undefined;
  }
  if (hash.startsWith(MESSAGE_PREFIX)) {
    const messageId = hash.slice(MESSAGE_PREFIX.length);
    return messageId ? { kind: "message", messageId } : undefined;
  }
  if (hash.startsWith(NOTIFICATION_PREFIX)) {
    const notificationId = hash.slice(NOTIFICATION_PREFIX.length);
    return notificationId ? { kind: "notification", notificationId } : undefined;
  }
  if (hash.startsWith(AGENT_MESSAGE_PREFIX)) {
    const messageId = hash.slice(AGENT_MESSAGE_PREFIX.length);
    return messageId ? { kind: "agentMessage", messageId } : undefined;
  }

  return undefined;
};
