import { Cookies, Headers } from "@effect/platform";
import {
  PREVIEW_GRANT_COOKIE_SUFFIX,
  PREVIEW_MAX_SESSION_MS,
} from "@reintersect/effect/previewUrls";
import { Array, Duration, Option, pipe, Record } from "effect";

const CLOUD_AUTH_COOKIE_PREFIXES = ["reintersect", "reintersect-staging"];
const COOKIE_NAME_PREFIX = /^__(?:Secure|Host)-/u;
const DOMAIN_ATTRIBUTE = /^domain=/iu;
const GRANT_SET_COOKIE_MAX_BYTES = 3800;

const cookieEntries = (headers: Headers.Headers) =>
  Option.getOrElse(Headers.get(headers, "cookie"), () => "")
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes("="));

const cookieName = (entry: string) => entry.slice(0, entry.indexOf("=")).trim();

const unprefixedCookieName = (name: string) => name.replace(COOKIE_NAME_PREFIX, "");

const cloudAuthCookieName = (name: string) =>
  CLOUD_AUTH_COOKIE_PREFIXES.some((prefix) => unprefixedCookieName(name).startsWith(`${prefix}.`));

const platformCookieName = (name: string, authCookiePrefix: string) =>
  cloudAuthCookieName(name) ||
  unprefixedCookieName(name) === `${authCookiePrefix}.${PREVIEW_GRANT_COOKIE_SUFFIX}`;

const sessionTokenCookieName = (name: string, authCookiePrefix: string) =>
  unprefixedCookieName(name) === `${authCookiePrefix}.session_token`;

const firstCookieValue = (headers: Headers.Headers, matches: (name: string) => boolean) =>
  pipe(
    cookieEntries(headers),
    Array.findFirst((entry) => matches(cookieName(entry))),
    Option.map((entry) => entry.slice(entry.indexOf("=") + 1)),
  );

export const sessionCookieHeader = (headers: Headers.Headers, authCookiePrefix: string) =>
  cookieEntries(headers)
    .filter((entry) => sessionTokenCookieName(cookieName(entry), authCookiePrefix))
    .join("; ");

export const grantCookieName = (authCookiePrefix: string) =>
  `__Host-${authCookiePrefix}.${PREVIEW_GRANT_COOKIE_SUFFIX}`;

export const grantCookieValue = (headers: Headers.Headers, authCookiePrefix: string) =>
  firstCookieValue(headers, (name) => name === grantCookieName(authCookiePrefix));

interface SetGrantCookieOptions {
  readonly cookies: Cookies.Cookies;
  readonly prefix: string;
  readonly value: string;
}

export const setGrantCookie = ({ cookies, prefix, value }: SetGrantCookieOptions) => {
  const grant = Cookies.unsafeSet(Cookies.empty, grantCookieName(prefix), value, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    maxAge: Duration.millis(PREVIEW_MAX_SESSION_MS),
  });

  return Cookies.toSetCookieHeaders(grant).some(
    (header) => header.length > GRANT_SET_COOKIE_MAX_BYTES,
  )
    ? cookies
    : Cookies.merge(cookies, grant);
};

export const applicationCookieHeader = (headers: Headers.Headers, authCookiePrefix: string) =>
  cookieEntries(headers)
    .filter((entry) => !platformCookieName(cookieName(entry), authCookiePrefix))
    .join("; ");

const hostScoped = (cookie: Cookies.Cookie, hostname: string) =>
  Option.fromNullable(cookie.options?.domain).pipe(
    Option.map((domain) => domain.toLowerCase().replace(/^\./u, "")),
    Option.getOrElse(() => hostname),
  ) === hostname;

const withoutDomain = (header: string) =>
  header
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "" && !DOMAIN_ATTRIBUTE.test(part))
    .join("; ");

interface ApplicationSetCookiesOptions {
  readonly setCookie: ReadonlyArray<string>;
  readonly hostname: string;
  readonly authCookiePrefix: string;
}

export const applicationSetCookies = ({
  setCookie,
  hostname,
  authCookiePrefix,
}: ApplicationSetCookiesOptions) =>
  Cookies.fromSetCookie(
    setCookie
      .filter((header) =>
        Record.values(Cookies.fromSetCookie(header).cookies).some(
          (cookie) =>
            !platformCookieName(cookie.name, authCookiePrefix) && hostScoped(cookie, hostname),
        ),
      )
      .map(withoutDomain),
  );
