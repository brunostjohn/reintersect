import type { ViewerHashTarget } from "@reintersect/connect-svelte/types";
import type { ConnectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
import type {
  ConnectConversationPathOptions,
  ConnectViewPathOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import { connectStartPath } from "@reintersect/connect-svelte/start";
import { CONNECT_VIEW_OPENED_FROM_PARAM } from "@reintersect/effect/schema/connectView";
import {
  CONNECT_MESSAGE_PARAM,
  CONNECT_REPLY_PARAM,
  connectConversationPath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";

const START_ACTION = "start"; // i18n-ignore: share form action

const API_SEGMENT = "api"; // i18n-ignore: share route segment

const SIGN_IN_PATH = "auth/begin"; // i18n-ignore: share route segment

const SIGN_OUT_PATH = "auth/signout"; // i18n-ignore: share route segment

export const CONNECT_VIEWER_RETURN_PARAM = "return";

const DECISION_HASH = "#decision";

const VIEWER_PATH = /^\/connect\/(?!join\/)[^/]+\/[^/]+(?:\/|$)/u;

export interface ConnectStartUrlOptions extends ConnectViewPathOptions {
  readonly dashboardOrigin: string;
}

export const connectStartUrl = ({ dashboardOrigin, ...view }: ConnectStartUrlOptions) =>
  new URL(connectStartPath(view), dashboardOrigin).toString();

export const connectViewerStartAction = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}?/${START_ACTION}`;

export interface ConnectViewerApiUrlOptions extends ConnectViewPathOptions {
  readonly origin: string;
}

export const connectViewerApiUrl = ({ origin, ...view }: ConnectViewerApiUrlOptions) =>
  `${origin.replace(/\/+$/u, "")}${connectViewPath(view)}/${API_SEGMENT}`;

export interface ConnectViewerSignInOptions extends ConnectViewPathOptions {
  readonly returnTo: string | null;
}

export const connectViewerSignInPath = ({ returnTo, ...view }: ConnectViewerSignInOptions) => {
  const path = `${connectViewPath(view)}/${SIGN_IN_PATH}`;

  return returnTo === null
    ? path
    : `${path}?${new URLSearchParams({ [CONNECT_VIEWER_RETURN_PARAM]: returnTo })}`;
};

export const connectViewerSignOutPath = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}/${SIGN_OUT_PATH}`;

export interface ViewerReturnToOptions {
  readonly path: string;
  readonly openedFrom: ConnectViewOpenedFrom | undefined;
}

export const viewerReturnTo = ({ path, openedFrom }: ViewerReturnToOptions) => {
  if (openedFrom === undefined) return path;

  const separator = path.includes("?") ? "&" : "?";

  return `${path}${separator}${new URLSearchParams({ [CONNECT_VIEW_OPENED_FROM_PARAM]: openedFrom })}`;
};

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

export interface ConnectMessagePageOptions extends ConnectViewPathOptions {
  readonly messageId: string | null;
}

export const connectMessagePagePath = ({ messageId, ...view }: ConnectMessagePageOptions) => {
  const path = connectViewPath(view);

  return messageId === null
    ? path
    : `${path}?${new URLSearchParams({ [CONNECT_MESSAGE_PARAM]: messageId })}`;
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
