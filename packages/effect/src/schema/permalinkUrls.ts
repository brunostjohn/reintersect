import {
  formatChatMessagePermalinkHash,
  formatMessagePermalinkHash,
  formatReplyPermalinkHash,
} from "./replyPermalink";
import { videoMomentSearch } from "./videoMoments";

export * from "./publicLinkUrls";

export interface CirclePathOptions {
  teamSlug: string;
}

export const circlePath = ({ teamSlug }: CirclePathOptions) => `/circles/${teamSlug}`;

export interface CirclePermalinkOptions extends CirclePathOptions {
  origin: string;
}

export const getCirclePermalink = ({ origin, ...path }: CirclePermalinkOptions) =>
  new URL(circlePath(path), origin).toString();

export const CIRCLE_VIEWS = ["chat", "conversations", "board", "table", "files", "apps"] as const;

export type CircleView = (typeof CIRCLE_VIEWS)[number];

export interface CircleViewPathOptions extends CirclePathOptions {
  view: CircleView;
}

const CIRCLE_VIEW_SEGMENTS: Record<CircleView, string> = {
  chat: "",
  conversations: "/conversations",
  board: "/board",
  table: "/table",
  files: "",
  apps: "/app-streams",
};

export const circleViewPath = ({ teamSlug, view }: CircleViewPathOptions) =>
  `${circlePath({ teamSlug })}${CIRCLE_VIEW_SEGMENTS[view]}`;

export interface ChatMessagePathOptions extends CirclePathOptions {
  messageId: string;
}

export const chatMessagePath = ({ messageId, teamSlug }: ChatMessagePathOptions) =>
  `${circlePath({ teamSlug })}${formatChatMessagePermalinkHash(messageId)}`;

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

export interface ChatMessagePermalinkOptions extends ChatMessagePathOptions {
  origin: string;
}

export const getChatMessagePermalink = ({ origin, ...path }: ChatMessagePermalinkOptions) =>
  new URL(chatMessagePath(path), origin).toString();

export interface CallPathOptions extends ConversationPathOptions {
  callId: string;
}

export const callPath = ({ callId, ...conversation }: CallPathOptions) =>
  `${conversationPath(conversation)}/call/${callId}`;

export interface CallPermalinkOptions extends CallPathOptions {
  origin: string;
}

export const getCallPermalink = ({ origin, ...path }: CallPermalinkOptions) =>
  new URL(callPath(path), origin).toString();

export const callCardPath = ({ callId, ...conversation }: CallPathOptions) =>
  `${conversationPath(conversation)}?${new URLSearchParams({ call: callId }).toString()}`;

export interface CallRecapPathOptions extends CallPathOptions {
  segment?: number | null;
  transcriptVersion?: number | null;
  source?: string | null;
  message?: string | null;
  item?: string | null;
  pane?: "transcript" | null;
}

const callRecapQuery = ({
  segment,
  transcriptVersion,
  source,
  message,
  item,
  pane,
}: Pick<
  CallRecapPathOptions,
  "segment" | "transcriptVersion" | "source" | "message" | "item" | "pane"
>) => {
  const params = new URLSearchParams();

  if (source !== null && source !== undefined) params.set("source", source);
  if (pane !== null && pane !== undefined) params.set("pane", pane);
  if (segment !== null && segment !== undefined) params.set("segment", String(segment));
  if (transcriptVersion !== null && transcriptVersion !== undefined) {
    params.set("transcriptVersion", String(transcriptVersion));
    if (!params.has("pane")) params.set("pane", "transcript");
  }
  if (item !== null && item !== undefined) params.set("item", item);
  if (message !== null && message !== undefined) {
    params.set("pane", "chat");
    params.set("message", message);
  }

  const query = params.toString();

  return query === "" ? "" : `?${query}`;
};

export const callRecapPath = ({
  segment,
  transcriptVersion,
  source,
  message,
  item,
  pane,
  ...call
}: CallRecapPathOptions) =>
  `${callPath(call)}/summary${callRecapQuery({ segment, transcriptVersion, source, message, item, pane })}`;

export interface CallRecapPermalinkOptions extends CallRecapPathOptions {
  origin: string;
}

export const getCallRecapPermalink = ({ origin, ...path }: CallRecapPermalinkOptions) =>
  new URL(callRecapPath(path), origin).toString();

export interface DmCallPathOptions extends PersonPathOptions {
  callId: string;
}

export const dmCallPath = ({ callId, ...person }: DmCallPathOptions) =>
  `${personPath(person)}/call/${callId}`;

export interface DmCallPermalinkOptions extends DmCallPathOptions {
  origin: string;
}

export const getDmCallPermalink = ({ origin, ...path }: DmCallPermalinkOptions) =>
  new URL(dmCallPath(path), origin).toString();

export type DmCallRecapPathOptions = DmCallPathOptions &
  Pick<
    CallRecapPathOptions,
    "segment" | "transcriptVersion" | "source" | "message" | "item" | "pane"
  >;

export const dmCallRecapPath = ({
  segment,
  transcriptVersion,
  source,
  message,
  item,
  pane,
  ...call
}: DmCallRecapPathOptions) =>
  `${dmCallPath(call)}/summary${callRecapQuery({ segment, transcriptVersion, source, message, item, pane })}`;

export type DmCallRecapPermalinkOptions = DmCallRecapPathOptions & { origin: string };

export const getDmCallRecapPermalink = ({ origin, ...path }: DmCallRecapPermalinkOptions) =>
  new URL(dmCallRecapPath(path), origin).toString();

export interface PublicCallRecapPermalinkOptions {
  origin: string;
  token: string;
}

export const getPublicCallRecapPermalink = ({ origin, token }: PublicCallRecapPermalinkOptions) =>
  new URL(`/call/${encodeURIComponent(token)}`, origin).toString();

export const getPublicCallRsvpPermalink = ({ origin, token }: PublicCallRecapPermalinkOptions) =>
  new URL(`/rsvp/${encodeURIComponent(token)}`, origin).toString();

export interface ConnectViewPathOptions {
  readonly connectionId: string;
  readonly key: string;
}

export const connectViewPath = ({ connectionId, key }: ConnectViewPathOptions) =>
  `/connect/${encodeURIComponent(connectionId)}/${encodeURIComponent(key)}`;

export interface ConnectViewUrlOptions extends ConnectViewPathOptions {
  readonly shareUrl: string;
}

export const connectViewUrl = ({ shareUrl, ...path }: ConnectViewUrlOptions) =>
  new URL(connectViewPath(path), shareUrl).toString();

export interface ConnectConversationPathOptions extends ConnectViewPathOptions {
  readonly postId: string;
}

export const connectConversationPath = ({ postId, ...view }: ConnectConversationPathOptions) =>
  `${connectViewPath(view)}/c/${encodeURIComponent(postId)}`;

export interface ConnectConversationUrlOptions extends ConnectConversationPathOptions {
  readonly shareUrl: string;
}

export const connectConversationUrl = ({ shareUrl, ...path }: ConnectConversationUrlOptions) =>
  new URL(connectConversationPath(path), shareUrl).toString();

export const connectCallAnchorId = (callId: string) => `call-${callId}`;

export interface ConnectCallRecapPathOptions extends ConnectConversationPathOptions {
  readonly callId: string;
}

export const connectCallRecapPath = ({ callId, ...conversation }: ConnectCallRecapPathOptions) =>
  `${connectConversationPath(conversation)}/call/${encodeURIComponent(callId)}`;

export interface ConnectCallRecapUrlOptions extends ConnectCallRecapPathOptions {
  readonly shareUrl: string;
}

export const connectCallRecapUrl = ({ shareUrl, ...path }: ConnectCallRecapUrlOptions) =>
  new URL(connectCallRecapPath(path), shareUrl).toString();

export const CONNECT_REPLY_PARAM = "reply";

export interface ConnectReplyPathOptions extends ConnectConversationPathOptions {
  readonly replyId: string;
  readonly search?: string;
}

export const connectReplyPath = ({
  replyId,
  search = "",
  ...conversation
}: ConnectReplyPathOptions) => {
  const params = new URLSearchParams({
    ...Object.fromEntries(new URLSearchParams(search).entries()),
    [CONNECT_REPLY_PARAM]: replyId,
  });

  return `${connectConversationPath(conversation)}?${params}${formatReplyPermalinkHash({ replyId })}`;
};

const CONNECT_CONVERSATIONS_SEGMENT = "conversations";

export const connectConversationsPath = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}/${CONNECT_CONVERSATIONS_SEGMENT}`;

export const CONNECT_MESSAGE_PARAM = "message";

export interface ConnectMessagePathOptions extends ConnectViewPathOptions {
  readonly messageId: string;
  readonly search?: string;
}

export const connectMessagePath = ({
  messageId,
  search = "",
  ...view
}: ConnectMessagePathOptions) => {
  const params = new URLSearchParams({
    ...Object.fromEntries(new URLSearchParams(search).entries()),
    [CONNECT_MESSAGE_PARAM]: messageId,
  });

  return `${connectViewPath(view)}?${params}${formatChatMessagePermalinkHash(messageId)}`;
};

export interface ConnectMessageUrlOptions extends ConnectMessagePathOptions {
  readonly shareUrl: string;
}

export const connectMessageUrl = ({ shareUrl, ...path }: ConnectMessageUrlOptions) =>
  new URL(connectMessagePath(path), shareUrl).toString();

export const CONNECT_JOIN_PATH = "/connect/join";

export const connectJoinPath = (token: string) =>
  `${CONNECT_JOIN_PATH}/${encodeURIComponent(token)}`;

export interface ConnectJoinUrlOptions {
  readonly shareUrl: string;
  readonly token: string;
}

export const connectJoinUrl = ({ shareUrl, token }: ConnectJoinUrlOptions) =>
  new URL(connectJoinPath(token), shareUrl).toString();

export interface OpenInWorkspacePathOptions {
  workspaceId: string;
  path: string;
}

export const openInWorkspacePath = ({ workspaceId, path }: OpenInWorkspacePathOptions) =>
  `/open/${encodeURIComponent(workspaceId)}${path}`;

export interface OpenInWorkspacePermalinkOptions extends OpenInWorkspacePathOptions {
  origin: string;
}

export const getOpenInWorkspacePermalink = ({
  origin,
  ...options
}: OpenInWorkspacePermalinkOptions) => new URL(openInWorkspacePath(options), origin).toString();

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

export interface StoryPathOptions {
  storyId: string;
}

export const storyPath = ({ storyId }: StoryPathOptions) => `/stories/${storyId}`;

export interface StoryPermalinkOptions extends StoryPathOptions {
  origin: string;
}

export const getStoryPermalink = ({ origin, ...path }: StoryPermalinkOptions) =>
  new URL(storyPath(path), origin).toString();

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
  | { kind: "call" | "callRecap"; postId: string; teamSlug: string; callId: string }
  | { kind: "agentConversation"; conversationId: string }
  | { kind: "story"; storyId: string };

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

  const callMatch =
    /^\/circles\/([^/]+)\/conversation\/([^/]+)\/call\/([^/]+)(\/summary)?\/?$/u.exec(pathname);
  if (callMatch?.[1] && callMatch[2] && callMatch[3]) {
    const teamSlug = decodePathSegment(callMatch[1]);
    const postId = decodePathSegment(callMatch[2]);
    const callId = decodePathSegment(callMatch[3]);
    const kind = callMatch[4] === undefined ? "call" : "callRecap";
    if (teamSlug && postId && callId) return { kind, postId, teamSlug, callId };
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

  const storyMatch = /^\/stories\/([^/]+)\/?$/u.exec(pathname);
  if (storyMatch?.[1]) {
    const storyId = decodePathSegment(storyMatch[1]);
    if (storyId) return { kind: "story", storyId };
  }
};
