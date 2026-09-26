import type { AgentMessagesAccess } from "@reintersect/effect/services";
import type { MultiSearchQuery, RecordAny } from "meilisearch";
import { agentMessagesAccessFilter, MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Array, Effect, Option, pipe, Schema, String } from "effect";

const LINKS_INDEX_UID = "links";
const LINKS_SEMANTIC_RATIO = 0.5;
const LINKS_CROP_LENGTH = 40;

export interface SearchLinksOptions {
  readonly access: AgentMessagesAccess;
  readonly keywordOnly: boolean;
  readonly limit: number;
  readonly query: string;
}

export interface LinkHit {
  readonly connectorResourceId: string;
  readonly favicon?: { readonly id: string; readonly key: string };
  readonly siteName: string;
  readonly snippet: string;
  readonly title: string;
  readonly url: string;
  readonly webPageId: string;
}

const LinkSearchHit = Schema.Struct({
  connectorResourceId: Schema.String,
  webPageId: Schema.String,
  url: Schema.String,
  host: Schema.String,
  title: Schema.String,
  siteName: Schema.String,
  description: Schema.String,
  excerpt: Schema.String,
  faviconId: Schema.optional(Schema.NullOr(Schema.String)),
  faviconKey: Schema.optional(Schema.NullOr(Schema.String)),
  _formatted: Schema.optional(
    Schema.Struct({
      description: Schema.optional(Schema.String),
      excerpt: Schema.optional(Schema.String),
    }),
  ),
});

const decodeLinkSearchHit = Schema.decodeUnknownOption(LinkSearchHit);

const searchQuery = ({
  access,
  keywordOnly,
  limit,
  query,
}: SearchLinksOptions): MultiSearchQuery => ({
  indexUid: LINKS_INDEX_UID,
  q: query,
  filter: agentMessagesAccessFilter(access),
  limit,
  attributesToCrop: ["description", "excerpt"],
  cropLength: LINKS_CROP_LENGTH,
  ...(keywordOnly
    ? {}
    : {
        hybrid: {
          embedder: EMBEDDER_NAME_BY_INDEX.links,
          semanticRatio: LINKS_SEMANTIC_RATIO,
        },
      }),
});

const faviconOf = ({ faviconId, faviconKey }: typeof LinkSearchHit.Type) =>
  faviconId && faviconKey ? { favicon: { id: faviconId, key: faviconKey } } : {};

const linkHit = (hit: typeof LinkSearchHit.Type): LinkHit => ({
  connectorResourceId: hit.connectorResourceId,
  ...faviconOf(hit),
  siteName: hit.siteName || hit.host,
  snippet: pipe(
    [hit._formatted?.description, hit.description, hit._formatted?.excerpt, hit.excerpt],
    Array.map((text) => text?.trim() ?? ""),
    Array.findFirst(String.isNonEmpty),
    Option.getOrElse(() => ""),
  ),
  title: hit.title || hit.host,
  url: hit.url,
  webPageId: hit.webPageId,
});

export const searchLinks = Effect.fn("search.answer.links")(function* (
  options: SearchLinksOptions,
) {
  const meilisearch = yield* MeilisearchService;

  const response = yield* meilisearch.multiSearch<RecordAny>({ queries: [searchQuery(options)] });
  const links = pipe(
    Array.head(response.results),
    Option.map((result) => result.hits),
    Option.getOrElse(() => Array.empty<RecordAny>()),
    Array.filterMap((hit) => decodeLinkSearchHit(hit)),
    Array.map(linkHit),
    Array.dedupeWith((left, right) => left.connectorResourceId === right.connectorResourceId),
    Array.take(options.limit),
  );

  yield* Effect.annotateCurrentSpan({ "search.answer.links": links.length });

  return links;
});
