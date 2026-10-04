import { JOIN_FROM_LANDING, JOIN_FROM_PARAM } from "@reintersect/connect-svelte/join";
import { CONNECT_JOIN_PATH, connectJoinPath } from "@reintersect/effect/schema/permalinkUrls";
import { String } from "effect";

const REINTERSECT_PATH_SEGMENT = "reintersect"; // i18n-ignore: dashboard route segment

export interface JoinReintersectUrlOptions {
  readonly dashboardOrigin: string;
  readonly token: string;
}

export const joinReintersectUrl = ({ dashboardOrigin, token }: JoinReintersectUrlOptions) => {
  const url = new URL(`${connectJoinPath(token)}/${REINTERSECT_PATH_SEGMENT}`, dashboardOrigin);
  url.searchParams.set(JOIN_FROM_PARAM, JOIN_FROM_LANDING);

  return url.toString();
};

export const isConnectJoinPath = (pathname: string) =>
  pathname === CONNECT_JOIN_PATH || String.startsWith(`${CONNECT_JOIN_PATH}/`)(pathname);
