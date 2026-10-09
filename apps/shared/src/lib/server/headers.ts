import { Option } from "effect";
import { SHARED_APPEND_LINK_HEADER, SHARED_ROBOTS, SHARED_STATUS_HEADER } from "$lib/constants";
import { isPublicLinkEmbedPath } from "$lib/publicLinks/paths";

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

const CSP_HEADER = "content-security-policy";

const FRAME_ANCESTORS = /frame-ancestors [^;]*/u;

const ANY_FRAME_ANCESTOR = "frame-ancestors *";

const pageStatus = (headers: Headers) =>
  Option.filter(
    Option.map(Option.fromNullable(headers.get(SHARED_STATUS_HEADER)), Number),
    Number.isInteger,
  );

const appendPageLink = (headers: Headers) => {
  const link = headers.get(SHARED_APPEND_LINK_HEADER);

  headers.delete(SHARED_APPEND_LINK_HEADER);

  if (link !== null) headers.append("link", link);
};

const allowAnyFrameAncestor = (headers: Headers) => {
  const policy = headers.get(CSP_HEADER);

  headers.delete("x-frame-options");

  if (policy !== null) headers.set(CSP_HEADER, policy.replace(FRAME_ANCESTORS, ANY_FRAME_ANCESTOR));
};

export const withSharedHeaders = (response: Response, pathname: string) => {
  const headers = new Headers(response.headers);
  const override = pageStatus(headers);

  headers.delete(SHARED_STATUS_HEADER);
  appendPageLink(headers);
  Object.entries(SHARED_RESPONSE_HEADERS).forEach(([name, value]) => {
    headers.set(name, value);
  });

  if (isPublicLinkEmbedPath(pathname)) allowAnyFrameAncestor(headers);

  const status = Option.getOrElse(override, () => response.status);

  if (status >= SERVER_ERROR_STATUS) headers.set("cache-control", UNCACHEABLE);

  return new Response(response.body, {
    status,
    statusText: Option.isSome(override) ? "" : response.statusText,
    headers,
  });
};
