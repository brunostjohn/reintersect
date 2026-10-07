import { CONNECT_VIEWER_NAME } from "$e2e/fixtures/connectData";

export interface ConnectViewerCookieOptions {
  readonly baseURL: string | undefined;
  readonly connectionId: string;
  readonly token: string;
}

export const connectViewerCookieName = (connectionId: string) => `rc_view_${connectionId}`;

export const connectViewerCookie = ({
  baseURL,
  connectionId,
  token,
}: ConnectViewerCookieOptions) => {
  if (baseURL === undefined) throw new Error("The shared e2e project needs a baseURL");

  return {
    name: connectViewerCookieName(connectionId),
    value: encodeURIComponent(
      JSON.stringify({ token, displayName: CONNECT_VIEWER_NAME, provider: "slack" }),
    ),
    domain: new URL(baseURL).hostname,
    path: `/connect/${connectionId}`,
    httpOnly: true,
    secure: false,
    sameSite: "Lax" as const,
  };
};
