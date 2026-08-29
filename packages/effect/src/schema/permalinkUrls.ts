import { formatMessagePermalinkHash, formatReplyPermalinkHash } from "./replyPermalink";

export interface CirclePathOptions {
  teamSlug: string;
}

export const circlePath = ({ teamSlug }: CirclePathOptions) => `/circles/${teamSlug}`;

export interface CirclePermalinkOptions extends CirclePathOptions {
  origin: string;
}

export const getCirclePermalink = ({ origin, ...path }: CirclePermalinkOptions) =>
  new URL(circlePath(path), origin).toString();

export interface PersonPathOptions {
  personId: string;
}

export const personPath = ({ personId }: PersonPathOptions) => `/people/${personId}`;

export interface PersonPermalinkOptions extends PersonPathOptions {
  origin: string;
}

export const getPersonPermalink = ({ origin, ...path }: PersonPermalinkOptions) =>
  new URL(personPath(path), origin).toString();

export interface ConversationPathOptions extends CirclePathOptions {
  postId: string;
}

export const conversationPath = ({ postId, teamSlug }: ConversationPathOptions) =>
  `${circlePath({ teamSlug })}/conversation/${postId}`;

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
  new URL(`${personPath({ personId })}${formatMessagePermalinkHash(messageId)}`, origin).toString();

export interface AgentConversationPathOptions {
  conversationId: string;
}

export const agentConversationPath = ({ conversationId }: AgentConversationPathOptions) =>
  `/agents/${conversationId}`;

export interface AgentConversationPermalinkOptions extends AgentConversationPathOptions {
  origin: string;
}

export const getAgentConversationPermalink = ({
  origin,
  ...path
}: AgentConversationPermalinkOptions) => new URL(agentConversationPath(path), origin).toString();
