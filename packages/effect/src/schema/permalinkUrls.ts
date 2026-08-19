import { formatMessagePermalinkHash, formatReplyPermalinkHash } from "./replyPermalink";

export interface ConversationPathOptions {
  postId: string;
  teamSlug: string;
}

export const conversationPath = ({ postId, teamSlug }: ConversationPathOptions) =>
  `/circles/${teamSlug}/conversation/${postId}`;

export interface ReplyPathOptions extends ConversationPathOptions {
  parentReplyId?: string | null;
  replyId: string;
}

export const replyPath = ({ parentReplyId, postId, replyId, teamSlug }: ReplyPathOptions) =>
  `${conversationPath({ postId, teamSlug })}${formatReplyPermalinkHash({ parentReplyId, replyId })}`;

export interface ConversationPermalinkOptions extends ConversationPathOptions {
  origin: string;
}

export const getConversationPermalink = ({ origin, ...path }: ConversationPermalinkOptions) =>
  new URL(conversationPath(path), origin).toString();

export interface ReplyPermalinkOptions extends ReplyPathOptions {
  origin: string;
}

export const getReplyPermalink = ({ origin, ...path }: ReplyPermalinkOptions) =>
  new URL(replyPath(path), origin).toString();

export interface MessagePermalinkOptions {
  origin: string;
  personId: string;
  messageId: string;
}

export const getMessagePermalink = ({ origin, personId, messageId }: MessagePermalinkOptions) =>
  new URL(`/people/${personId}${formatMessagePermalinkHash(messageId)}`, origin).toString();
