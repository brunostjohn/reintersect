import { Cookies, Headers } from "@effect/platform";
import { Option, Record } from "effect";

const CLOUD_AUTH_COOKIE_PREFIXES = ["reintersect", "reintersect-staging"];
const SECURE_COOKIE_PREFIX = "__Secure-";
const DOMAIN_ATTRIBUTE = /^domain=/iu;

const cookieEntries = (headers: Headers.Headers) =>
  Option.getOrElse(Headers.get(headers, "cookie"), () => "")
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes("="));

const cookieName = (entry: string) => entry.slice(0, entry.indexOf("=")).trim();

const unsecureCookieName = (name: string) =>
  name.startsWith(SECURE_COOKIE_PREFIX) ? name.slice(SECURE_COOKIE_PREFIX.length) : name;

const cloudAuthCookieName = (name: string) =>
  CLOUD_AUTH_COOKIE_PREFIXES.some((prefix) => unsecureCookieName(name).startsWith(`${prefix}.`));

export const sessionCookieHeader = (headers: Headers.Headers, authCookiePrefix: string) =>
  cookieEntries(headers)
    .filter(
      (entry) => unsecureCookieName(cookieName(entry)) === `${authCookiePrefix}.session_token`,
    )
    .join("; ");

export const applicationCookieHeader = (headers: Headers.Headers) =>
  cookieEntries(headers)
    .filter((entry) => !cloudAuthCookieName(cookieName(entry)))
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
    (cookie) => !cloudAuthCookieName(cookie.name) && hostScoped(cookie, hostname),
  );

export const applicationSetCookies = ({ setCookie, hostname }: ApplicationSetCookiesOptions) =>
  Cookies.fromSetCookie(
    setCookie.filter((header) => applicationSetCookie(header, hostname)).map(withoutDomain),
  );
