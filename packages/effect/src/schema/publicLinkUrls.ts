import type { PublicLinkKind } from "#types/publicLinkKind";
import { Array, Option, Record } from "effect";
import { parseLinkUrl } from "#links/schema";

export const PUBLIC_LINK_SEGMENTS = {
  post: "post",
  decision: "decision",
  agentChat: "chat",
  passport: "passport",
  chatMessage: "message",
  chatConversation: "conversation",
  story: "story",
} as const satisfies { readonly [Kind in PublicLinkKind]: string };

export const PUBLIC_LINK_EMBED_WIDTH = 560;

export const PUBLIC_LINK_EMBED_HEIGHT = 188;

const PUBLIC_LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

const PUBLIC_LINK_PATH = /^\/([^/]+)\/([^/]+)\/?$/u;

const SHARE_APP_HOST = "shared.reintersect.com";

const SHARE_APP_INTERNAL_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.shared-internal\.corp\.reintersect\.com$/u;

export const isPublicLinkTokenShape = (token: string) => PUBLIC_LINK_TOKEN_PATTERN.test(token);

export interface PublicLinkPathOptions {
  readonly kind: PublicLinkKind;
  readonly token: string;
}

export const publicLinkPath = ({ kind, token }: PublicLinkPathOptions) =>
  `/${PUBLIC_LINK_SEGMENTS[kind]}/${encodeURIComponent(token)}`;

export const publicLinkEmbedPath = (path: PublicLinkPathOptions) => `/embed${publicLinkPath(path)}`;

export interface PublicLinkPermalinkOptions extends PublicLinkPathOptions {
  readonly origin: string;
}

export const getPublicLinkPermalink = ({ origin, ...path }: PublicLinkPermalinkOptions) =>
  new URL(publicLinkPath(path), origin).toString();

export const getPublicLinkEmbedUrl = ({ origin, ...path }: PublicLinkPermalinkOptions) =>
  new URL(publicLinkEmbedPath(path), origin).toString();

export interface PublicLinkEmbedHtmlOptions extends PublicLinkPermalinkOptions {
  readonly frameTitle: string;
  readonly width?: number;
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const getPublicLinkEmbedHtml = ({
  frameTitle,
  width = PUBLIC_LINK_EMBED_WIDTH,
  ...link
}: PublicLinkEmbedHtmlOptions) =>
  [
    `<iframe src="${escapeHtml(getPublicLinkEmbedUrl(link))}"`,
    `width="${width}" height="${PUBLIC_LINK_EMBED_HEIGHT}"`,
    `frameborder="0" loading="lazy" title="${escapeHtml(frameTitle)}"`,
    `style="border:0;border-radius:12px;max-width:100%"></iframe>`,
  ].join(" ");

export interface PublicLinkFilePathOptions {
  readonly token: string;
  readonly fileId: string;
}

export const publicLinkFilePath = ({ token, fileId }: PublicLinkFilePathOptions) =>
  `/public-links/${encodeURIComponent(token)}/files/${encodeURIComponent(fileId)}`;

export interface PublicLinkUrlOptions {
  readonly extraOrigins?: ReadonlyArray<string>;
}

const originOf = (value: string) => Option.map(parseLinkUrl(value), (url) => url.origin);

const isShareAppOrigin = (url: URL, { extraOrigins = [] }: PublicLinkUrlOptions) =>
  (url.protocol === "https:" &&
    url.port === "" &&
    (url.hostname === SHARE_APP_HOST || SHARE_APP_INTERNAL_HOST.test(url.hostname))) ||
  Array.some(extraOrigins, (origin) => Option.contains(originOf(origin), url.origin));

export const kindOfSegment = (segment: string) =>
  Array.findFirst(
    Record.keys(PUBLIC_LINK_SEGMENTS),
    (kind) => PUBLIC_LINK_SEGMENTS[kind] === segment,
  );

export const parsePublicLinkUrl = (value: string, options: PublicLinkUrlOptions = {}) =>
  Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.filter((url) => isShareAppOrigin(url, options)),
      Option.flatMap((url) => Option.fromNullable(PUBLIC_LINK_PATH.exec(url.pathname))),
      Option.flatMap(([, segment = "", encodedToken = ""]) =>
        Option.all({
          kind: kindOfSegment(segment),
          token: Option.liftThrowable(decodeURIComponent)(encodedToken).pipe(
            Option.filter(isPublicLinkTokenShape),
          ),
        }),
      ),
    ),
  );
