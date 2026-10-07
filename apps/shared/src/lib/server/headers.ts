import { Option } from "effect";
import { SHARED_ROBOTS, SHARED_STATUS_HEADER } from "$lib/constants";

const SHARED_RESPONSE_HEADERS = {
  "x-robots-tag": SHARED_ROBOTS,
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  // i18n-ignore: Permissions-Policy header value
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
} as const;

const UNCACHEABLE = "private, no-store";

const SERVER_ERROR_STATUS = 500;

const pageStatus = (headers: Headers) =>
  Option.filter(
    Option.map(Option.fromNullable(headers.get(SHARED_STATUS_HEADER)), Number),
    Number.isInteger,
  );

export const withSharedHeaders = (response: Response) => {
  const headers = new Headers(response.headers);
  const override = pageStatus(headers);

  headers.delete(SHARED_STATUS_HEADER);
  Object.entries(SHARED_RESPONSE_HEADERS).forEach(([name, value]) => {
    headers.set(name, value);
  });

  const status = Option.getOrElse(override, () => response.status);

  if (status >= SERVER_ERROR_STATUS) headers.set("cache-control", UNCACHEABLE);

  return new Response(response.body, {
    status,
    statusText: Option.isSome(override) ? "" : response.statusText,
    headers,
  });
};
