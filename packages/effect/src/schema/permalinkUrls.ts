import { formatMessagePermalinkHash, formatReplyPermalinkHash } from "./replyPermalink";
import { videoMomentSearch } from "./videoMoments";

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

export interface VideoMomentPathOptions extends ConversationPathOptions {
  readonly replyId?: string | null;
  readonly parentReplyId?: string | null;
  readonly fileUploadId: string;
  readonly timeMs: number;
}

export const videoMomentPath = ({
  fileUploadId,
  parentReplyId,
  postId,
  replyId,
  teamSlug,
  timeMs,
}: VideoMomentPathOptions) => {
  const path = `${conversationPath({ postId, teamSlug })}${videoMomentSearch({ fileUploadId, timeMs })}`;

  return replyId ? `${path}${formatReplyPermalinkHash({ parentReplyId, replyId })}` : path;
};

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

export interface AppStreamsPathOptions extends CirclePathOptions {
  streamId?: string;
}

export const appStreamsPath = ({ streamId, teamSlug }: AppStreamsPathOptions) =>
  streamId === undefined
    ? `${circlePath({ teamSlug })}/app-streams`
    : `${circlePath({ teamSlug })}/app-streams?stream=${encodeURIComponent(streamId)}`;

export interface AppStreamPermalinkOptions extends CirclePathOptions {
  appStreamId: string;
  origin: string;
}

export const getAppStreamPermalink = ({
  appStreamId,
  origin,
  teamSlug,
}: AppStreamPermalinkOptions) =>
  new URL(appStreamsPath({ streamId: appStreamId, teamSlug }), origin).toString();

export type PermalinkPathTarget =
  | { kind: "person"; personId: string }
  | { kind: "circle"; teamSlug: string }
  | { kind: "conversation"; postId: string; teamSlug: string }
  | { kind: "agentConversation"; conversationId: string };

const decodePathSegment = (segment: string) => {
  try {
    const decoded = decodeURIComponent(segment);
    if (!decoded || decoded.includes("/")) return;
    return decoded;
  } catch {
    return;
  }
};

export const parsePermalinkPath = (pathname: string): PermalinkPathTarget | undefined => {
  const personMatch = /^\/people\/([^/]+)\/?$/u.exec(pathname);
  if (personMatch?.[1]) {
    const personId = decodePathSegment(personMatch[1]);
    if (personId) return { kind: "person", personId };
  }

  const conversationMatch = /^\/circles\/([^/]+)\/conversation\/([^/]+)\/?$/u.exec(pathname);
  if (conversationMatch?.[1] && conversationMatch[2]) {
    const teamSlug = decodePathSegment(conversationMatch[1]);
    const postId = decodePathSegment(conversationMatch[2]);
    if (teamSlug && postId) return { kind: "conversation", postId, teamSlug };
  }

  const circleMatch = /^\/circles\/([^/]+)\/?$/u.exec(pathname);
  if (circleMatch?.[1]) {
    const teamSlug = decodePathSegment(circleMatch[1]);
    if (teamSlug) return { kind: "circle", teamSlug };
  }

  const agentConversationMatch = /^\/agents\/([^/]+)\/?$/u.exec(pathname);
  if (agentConversationMatch?.[1]) {
    const conversationId = decodePathSegment(agentConversationMatch[1]);
    if (conversationId) return { kind: "agentConversation", conversationId };
  }
};
