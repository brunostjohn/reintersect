import { Cookies, Headers } from "@effect/platform";
import { Option, Record } from "effect";

const AUTH_COOKIE_NAME = /^(?:__Secure-|__Host-)?better-auth(?:-[a-z0-9-]+)?\./u;
const SESSION_COOKIE_NAME = /^(?:__Secure-)?better-auth\.session_token$/u;
const DOMAIN_ATTRIBUTE = /^domain=/iu;

const cookieEntries = (headers: Headers.Headers) =>
  Option.getOrElse(Headers.get(headers, "cookie"), () => "")
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes("="));

const cookieName = (entry: string) => entry.slice(0, entry.indexOf("=")).trim();

export const sessionCookieHeader = (headers: Headers.Headers) =>
  cookieEntries(headers)
    .filter((entry) => SESSION_COOKIE_NAME.test(cookieName(entry)))
    .join("; ");

export const applicationCookieHeader = (headers: Headers.Headers) =>
  cookieEntries(headers)
    .filter((entry) => !AUTH_COOKIE_NAME.test(cookieName(entry)))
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
}

const applicationSetCookie = (header: string, hostname: string) =>
  Record.values(Cookies.fromSetCookie(header).cookies).some(
    (cookie) => !AUTH_COOKIE_NAME.test(cookie.name) && hostScoped(cookie, hostname),
  );

export const applicationSetCookies = ({ setCookie, hostname }: ApplicationSetCookiesOptions) =>
  Cookies.fromSetCookie(
    setCookie.filter((header) => applicationSetCookie(header, hostname)).map(withoutDomain),
  );
