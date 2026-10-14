import type { ConnectViewSession } from "@reintersect/effect/schema/connectView";
import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import type { Cookies } from "@sveltejs/kit";
import { randomBytes } from "node:crypto";
import { ConnectChatProviderSchema } from "@reintersect/effect/schema/connect";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { DateTime, Duration, Option, pipe, Schema } from "effect";

const VIEWER_COOKIE_PREFIX = "rc_view_";

const VIEWER_RETURN_COOKIE_PREFIX = "rc_view_return_";

const VIEWER_RETURN_TTL = Duration.minutes(10);

const VIEWER_SIGN_IN_COOKIE_PREFIX = "rc_view_signin_";

const VIEWER_SIGN_IN_TTL = Duration.minutes(10);

const VIEWER_SIGN_IN_NONCE_BYTES = 32;

const VIEWER_AS_COOKIE_PREFIX = "rc_view_as_";

const VIEWER_AS_TTL = Duration.minutes(10);

const VIEWER_RETURN_SUFFIX =
  /^(?:\/conversations|\/c\/[\w-]{1,256}(?:\/call\/[\w-]{1,256})?)?(?:\?[\w%=&.~+-]*)?$/u;

const ViewerCookieSchema = Schema.parseJson(
  Schema.Struct({
    token: Schema.String,
    displayName: Schema.String,
    provider: ConnectChatProviderSchema,
  }),
);

const viewerCookieName = (connectionId: string) => `${VIEWER_COOKIE_PREFIX}${connectionId}`;

const viewerCookieOptions = (connectionId: string) =>
  ({
    path: `/connect/${encodeURIComponent(connectionId)}`,
    httpOnly: true,
    sameSite: "lax",
  }) as const;

export const readViewerCookie = (cookies: Cookies, connectionId: string) =>
  Schema.decodeUnknownOption(ViewerCookieSchema)(cookies.get(viewerCookieName(connectionId)));

export const readViewerToken = (cookies: Cookies, connectionId: string) =>
  Option.map(readViewerCookie(cookies, connectionId), ({ token }) => token);

export interface WriteViewerCookieOptions {
  readonly cookies: Cookies;
  readonly connectionId: string;
  readonly session: ConnectViewSession;
}

export const writeViewerCookie = ({ cookies, connectionId, session }: WriteViewerCookieOptions) =>
  cookies.set(
    viewerCookieName(connectionId),
    Schema.encodeSync(ViewerCookieSchema)({
      token: session.token,
      displayName: session.displayName,
      provider: session.provider,
    }),
    { ...viewerCookieOptions(connectionId), expires: DateTime.toDateUtc(session.expiresAt) },
  );

export const clearViewerCookie = (cookies: Cookies, connectionId: string) =>
  cookies.delete(viewerCookieName(connectionId), viewerCookieOptions(connectionId));

export interface ViewerReturnOptions {
  readonly view: ConnectViewPathOptions;
  readonly candidate: string | null | undefined;
}

export const viewerReturnPath = ({ view, candidate }: ViewerReturnOptions) => {
  const home = connectViewPath(view);

  return pipe(
    Option.fromNullable(candidate),
    Option.filter(
      (path) => path.startsWith(home) && VIEWER_RETURN_SUFFIX.test(path.slice(home.length)),
    ),
  );
};

export interface WriteViewerReturnOptions {
  readonly cookies: Cookies;
  readonly view: ConnectViewPathOptions;
  readonly path: string;
}

export const writeViewerReturn = ({ cookies, view, path }: WriteViewerReturnOptions) =>
  cookies.set(`${VIEWER_RETURN_COOKIE_PREFIX}${view.connectionId}`, path, {
    ...viewerCookieOptions(view.connectionId),
    maxAge: Duration.toSeconds(VIEWER_RETURN_TTL),
  });

export const takeViewerReturn = (cookies: Cookies, view: ConnectViewPathOptions) => {
  const name = `${VIEWER_RETURN_COOKIE_PREFIX}${view.connectionId}`;
  const candidate = cookies.get(name);

  cookies.delete(name, viewerCookieOptions(view.connectionId));

  return viewerReturnPath({ view, candidate });
};

export interface ViewerCookieRequest {
  readonly cookies: Cookies;
  readonly connectionId: string;
}

export const startViewerSignIn = ({ cookies, connectionId }: ViewerCookieRequest) => {
  const nonce = randomBytes(VIEWER_SIGN_IN_NONCE_BYTES).toString("base64url");

  cookies.set(`${VIEWER_SIGN_IN_COOKIE_PREFIX}${connectionId}`, nonce, {
    ...viewerCookieOptions(connectionId),
    maxAge: Duration.toSeconds(VIEWER_SIGN_IN_TTL),
  });

  return hashSecret(nonce);
};

export const takeViewerSignInBinding = ({ cookies, connectionId }: ViewerCookieRequest) => {
  const name = `${VIEWER_SIGN_IN_COOKIE_PREFIX}${connectionId}`;
  const nonce = cookies.get(name);

  cookies.delete(name, viewerCookieOptions(connectionId));

  return Option.map(Option.fromNullable(nonce), hashSecret);
};

export interface WriteViewerNotMemberOptions extends ViewerCookieRequest {
  readonly displayName: string;
}

export const writeViewerNotMember = ({
  cookies,
  connectionId,
  displayName,
}: WriteViewerNotMemberOptions) =>
  cookies.set(`${VIEWER_AS_COOKIE_PREFIX}${connectionId}`, displayName, {
    ...viewerCookieOptions(connectionId),
    maxAge: Duration.toSeconds(VIEWER_AS_TTL),
  });

export const readViewerNotMember = ({ cookies, connectionId }: ViewerCookieRequest) =>
  Option.fromNullable(cookies.get(`${VIEWER_AS_COOKIE_PREFIX}${connectionId}`));
