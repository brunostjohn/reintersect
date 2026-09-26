import type { ExternalReferenceProvider } from "./types";
import { Option, Schema } from "effect";
import { LINK_URL_MAX_LENGTH, LinkUrlSchema, normalizeLinkUrl, parseLinkUrl } from "#links/index";
import { ExternalReferenceDisplayFields } from "./common";

// biome-ignore lint/suspicious/noControlCharactersInRegex: URL parsing must reject characters that URL normalizes away.
const UNSAFE_URL_CHARACTERS = /[\\\u0000- \u007f-\u009f]/u;

export const parseWebReferenceUrl = (value: string) => {
  if (UNSAFE_URL_CHARACTERS.test(value)) return;

  return Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.map(() => normalizeLinkUrl(value)),
      Option.filter((identifier) => identifier.length <= LINK_URL_MAX_LENGTH),
      Option.map((identifier) => ({
        provider: "web" as const,
        kind: "page" as const,
        identifier,
        url: value,
      })),
    ),
  );
};

export const WebReferenceTarget = Schema.Struct({
  provider: Schema.Literal("web"),
  kind: Schema.Literal("page"),
  identifier: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(LINK_URL_MAX_LENGTH)),
  url: LinkUrlSchema,
}).pipe(Schema.filter(({ identifier, url }) => normalizeLinkUrl(url) === identifier));

export type WebReferenceTarget = typeof WebReferenceTarget.Type;

export const WebPageFailureSchema = Schema.Literal(
  "invalid",
  "blocked",
  "timeout",
  "unreachable",
  "upstream_status",
  "not_found",
  "too_large",
  "unsupported",
);

export type WebPageFailureValue = typeof WebPageFailureSchema.Type;

export const WebCrawlStatusSchema = Schema.Literal("pending", "ready", "failed");

export type WebCrawlStatus = typeof WebCrawlStatusSchema.Type;

const WebBoundedText = Schema.String.pipe(Schema.maxLength(512));

const WebUrl = Schema.String.pipe(Schema.maxLength(LINK_URL_MAX_LENGTH));

const WebStorageKey = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(1024));

const WebPixels = Schema.Number.pipe(Schema.finite(), Schema.int(), Schema.positive());

export const WebReferenceImage = Schema.Struct({
  key: WebStorageKey,
  width: WebPixels,
  height: WebPixels,
});

export const WebReferenceFavicon = Schema.Struct({
  id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
  key: WebStorageKey,
});

export const WebReferenceDetails = Schema.Struct({
  provider: Schema.Literal("web"),
  kind: Schema.Literal("page"),
  ...ExternalReferenceDisplayFields,
  webPageId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
  host: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
  siteName: Schema.NullOr(WebBoundedText),
  ogType: Schema.NullOr(WebBoundedText),
  publishedAt: Schema.NullOr(Schema.String),
  author: Schema.NullOr(WebBoundedText),
  lang: Schema.NullOr(Schema.String.pipe(Schema.maxLength(64))),
  contentType: Schema.NullOr(Schema.String.pipe(Schema.maxLength(256))),
  canonicalUrl: Schema.NullOr(WebUrl),
  finalUrl: Schema.NullOr(WebUrl),
  image: Schema.NullOr(WebReferenceImage),
  favicon: Schema.NullOr(WebReferenceFavicon),
  crawlStatus: WebCrawlStatusSchema,
  failure: Schema.NullOr(WebPageFailureSchema),
  fetchedAt: Schema.NullOr(Schema.String),
});

export type WebReferenceDetails = typeof WebReferenceDetails.Type;

export const WEB_REFERENCE_PROVIDER = {
  name: "web",
  parseUrl: parseWebReferenceUrl,
  parseIdentifier: () => undefined,
} satisfies ExternalReferenceProvider<WebReferenceTarget>;
