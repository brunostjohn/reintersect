import type { AuthorizedPreview } from "#types";
import { Cookies, Headers } from "@effect/platform";
import {
  PREVIEW_HOST_HEADER,
  PREVIEW_PORT_HEADER,
  PREVIEW_PROTOCOL_HEADER,
  PREVIEW_SECRET_HEADER,
  PREVIEW_VIEWER_HEADER,
} from "@reintersect/effect/previewUrls";
import { Match, Option, pipe } from "effect";
import { applicationCookieHeader } from "#cookies";
import { redirectLocation } from "#redirects";

const PRIVATE_HEADER = /^(?:x-reintersect-preview-|x-forwarded-|cf-)/u;
const CORS_ALLOW_HEADER = /^access-control-allow-/u;
const NO_STORE = /(?:^|,)\s*no-store(?:\s*(?:=|,|$))/iu;
const IMMUTABLE = /(?:^|,)\s*immutable(?:\s*(?:=|,|$))/iu;
const IMMUTABLE_CACHE_CONTROL = "private, max-age=31536000, immutable";
const SERVER_TIMING_DESC = /^[A-Za-z0-9_-]+$/u;
const HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "forwarded",
];

const forwardable = (headers: Headers.Headers) => {
  const nominated = Option.getOrElse(Headers.get(headers, "connection"), () => "")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== "" && name !== "upgrade");

  return Headers.remove(headers, [...HOP_HEADERS, ...nominated, PRIVATE_HEADER]);
};

interface UpstreamHeadersOptions {
  readonly headers: Headers.Headers;
  readonly publicUrl: URL;
  readonly target: AuthorizedPreview["target"];
  readonly viewer: Option.Option<string>;
  readonly authCookiePrefix: string;
}

export const upstreamHeaders = ({
  headers,
  publicUrl,
  target,
  viewer,
  authCookiePrefix,
}: UpstreamHeadersOptions) => {
  const cookie = applicationCookieHeader(headers, authCookiePrefix);

  return pipe(
    forwardable(headers),
    Headers.remove(["sec-websocket-extensions", "cookie"]),
    Headers.setAll({
      cookie: cookie === "" ? undefined : cookie,
      host: new URL(target.origin).host,
      [PREVIEW_SECRET_HEADER]: target.secret,
      [PREVIEW_PORT_HEADER]: String(target.port),
      [PREVIEW_PROTOCOL_HEADER]: target.protocol,
      [PREVIEW_HOST_HEADER]: publicUrl.host,
      [PREVIEW_VIEWER_HEADER]: Option.getOrUndefined(viewer),
      "x-forwarded-proto": publicUrl.protocol.slice(0, -1),
    }),
  );
};

interface ResponseHeadersOptions {
  readonly status: number;
  readonly headers: Headers.Headers;
  readonly publicUrl: URL;
  readonly target: AuthorizedPreview["target"];
  readonly redirectOrigins: AuthorizedPreview["redirectOrigins"];
  readonly allowedOrigin: string | null;
}

export const responseHeaders = ({
  status,
  headers,
  publicUrl,
  target,
  redirectOrigins,
  allowedOrigin,
}: ResponseHeadersOptions) => {
  const upstreamCacheControl = Headers.get(headers, "cache-control");
  const canRevalidate =
    status === 304 || Headers.has(headers, "etag") || Headers.has(headers, "last-modified");
  const immutable = Option.exists(upstreamCacheControl, (value) => IMMUTABLE.test(value));
  const preventsStorage =
    Option.exists(upstreamCacheControl, (value) => NO_STORE.test(value)) ||
    Headers.has(headers, "set-cookie") ||
    Option.exists(
      Headers.get(headers, "content-type"),
      (value) => value.split(";")[0].trim().toLowerCase() === "text/event-stream",
    );
  const cacheControl = Match.value({ immutable, canRevalidate, preventsStorage }).pipe(
    Match.when({ preventsStorage: true }, () => "private, no-store"),
    Match.when({ immutable: true }, () => IMMUTABLE_CACHE_CONTROL),
    Match.when({ canRevalidate: true }, () => "private, no-cache"),
    Match.orElse(() => "private, no-store"),
  );

  return pipe(
    forwardable(headers),
    Headers.remove([
      "clear-site-data",
      "sec-websocket-accept",
      "sec-websocket-extensions",
      "set-cookie",
      CORS_ALLOW_HEADER,
    ]),
    Headers.setAll({
      "cache-control": cacheControl,
      "referrer-policy": "same-origin",
      vary: Headers.get(headers, "vary").pipe(
        Option.map((value) => `${value}, Origin`),
        Option.getOrElse(() => "Origin"),
      ),
      "access-control-allow-origin": allowedOrigin ?? undefined,
      "access-control-allow-credentials": allowedOrigin === null ? undefined : "true",
      location: Headers.get(headers, "location").pipe(
        Option.map((location) =>
          redirectLocation({ location, publicUrl, target, redirectOrigins }),
        ),
        Option.getOrUndefined,
      ),
    }),
  );
};

interface ServerTimingEntry {
  readonly name: string;
  readonly dur: number;
  readonly desc?: string;
}

export const serverTiming = (
  existing: Option.Option<string>,
  entries: ReadonlyArray<ServerTimingEntry>,
) =>
  [
    ...Option.toArray(existing),
    ...entries.map(({ name, dur, desc }) =>
      [
        name,
        `dur=${Math.round(dur * 10) / 10}`,
        ...Option.fromNullable(desc).pipe(
          Option.filter((value) => SERVER_TIMING_DESC.test(value)),
          Option.map((value) => `desc=${value}`),
          Option.toArray,
        ),
      ].join(";"),
    ),
  ].join(", ");

interface WebHeadersOptions {
  readonly headers: Headers.Headers;
  readonly cookies: Cookies.Cookies;
}

export const webHeaders = ({ headers, cookies }: WebHeadersOptions) => [
  ...Object.entries(headers),
  ...Cookies.toSetCookieHeaders(cookies).map((value) => ["set-cookie", value]),
];
