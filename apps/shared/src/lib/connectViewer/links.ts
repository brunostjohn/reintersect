import type { ViewerHashTarget } from "@reintersect/connect-svelte/types";
import type {
  ConnectConversationPathOptions,
  ConnectViewPathOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import {
  CONNECT_REPLY_PARAM,
  connectConversationPath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";

const START_SEGMENT = "start"; // i18n-ignore: dashboard route segment

const DECISION_HASH = "#decision";

const VIEWER_PATH = /^\/connect\/(?!join\/)[^/]+\/[^/]+(?:\/|$)/u;

export interface ConnectStartUrlOptions extends ConnectViewPathOptions {
  readonly dashboardOrigin: string;
}

export const connectStartUrl = ({ dashboardOrigin, ...view }: ConnectStartUrlOptions) =>
  new URL(`${connectViewPath(view)}/${START_SEGMENT}`, dashboardOrigin).toString();

export interface ConnectConversationPageOptions extends ConnectConversationPathOptions {
  readonly replyId: string | null;
}

export const connectConversationPagePath = ({
  replyId,
  ...conversation
}: ConnectConversationPageOptions) => {
  const path = connectConversationPath(conversation);

  return replyId === null
    ? path
    : `${path}?${new URLSearchParams({ [CONNECT_REPLY_PARAM]: replyId })}`;
};

export interface ViewerConversationTargetOptions {
  readonly replyId: string | null;
  readonly hash: string;
}

export const viewerConversationTarget = ({
  replyId,
  hash,
}: ViewerConversationTargetOptions): ViewerHashTarget | null => {
  if (replyId !== null) return { kind: "reply", replyId };

  return hash === DECISION_HASH ? { kind: "decision" } : null;
};

export const isConnectViewerPath = (pathname: string) => VIEWER_PATH.test(pathname);
