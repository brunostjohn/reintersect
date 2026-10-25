import type { MultiSearchQueryWithFederation } from "meilisearch";
import type { SearchGates, SearchHit, SearchIndexName, SearchScope } from "./types";
import { Meilisearch } from "meilisearch";
import { dev, MEILISEARCH_URL } from "@/lib/constants";

const FEDERATION_LIMIT = 50;
const SEARCH_RANKING_SCORE_THRESHOLD = 0.1;
const ACTIVE_MEMBERS_FILTER = "deactivated = false";
const POSTS_EMBEDDER = "posts-text";
const HYBRID_SEMANTIC_RATIO = 0.5;
const CALL_FEDERATION_WEIGHT = 0.9;
const IMPORTED_MESSAGE_FEDERATION_WEIGHT = 0.8;
const ONE_MOMENT_PER_CALL = { distinct: "callId" } as const;

interface FederatedSearchOptions {
  token: string;
  queries: MultiSearchQueryWithFederation[];
  limit?: number;
  signal?: AbortSignal;
}

export const federatedSearch = async ({
  token,
  queries,
  limit = FEDERATION_LIMIT,
  signal,
}: FederatedSearchOptions): Promise<SearchHit[]> => {
  if (queries.length === 0) return [];
  const meili = new Meilisearch({ apiKey: token, host: MEILISEARCH_URL });
  const { hits } = await meili.multiSearch({ federation: { limit }, queries }, { signal });
  return hits as unknown as SearchHit[];
};

type IndexOptions = Omit<MultiSearchQueryWithFederation, "indexUid" | "q">;

const INDEX_OPTIONS: Record<SearchIndexName, IndexOptions> = {
  members: { filter: ACTIVE_MEMBERS_FILTER },
  circles: {},
  posts: dev ? {} : { hybrid: { embedder: POSTS_EMBEDDER, semanticRatio: HYBRID_SEMANTIC_RATIO } },
  comments: {},
  decisions: {
    attributesToRetrieve: ["id", "postId", "title", "summary", "context", "circle"],
  },
  assets: {
    attributesToRetrieve: [
      "id",
      "kind",
      "fileName",
      "mimeType",
      "caption",
      "source",
      "teamId",
      "postId",
      "commentId",
      "commentParentId",
      "conversationId",
      "durationMs",
      "thumbnailUrl",
      "authorMemberId",
      "createdAt",
    ],
  },
  assetParts: {
    distinct: "fileUploadId",
    attributesToRetrieve: [
      "id",
      "fileUploadId",
      "kind",
      "number",
      "label",
      "startMs",
      "fileName",
      "mimeType",
      "source",
      "teamId",
      "postId",
      "commentId",
      "commentParentId",
      "conversationId",
      "authorMemberId",
      "createdAt",
    ],
  },
  links: {
    attributesToRetrieve: [
      "id",
      "connectorResourceId",
      "webPageId",
      "url",
      "host",
      "title",
      "siteName",
      "description",
      "excerpt",
      "thumbnailUrl",
      "faviconId",
      "faviconKey",
    ],
  },
  agentConversations: {
    attributesToSearchOn: ["title", "summary"],
    attributesToRetrieve: ["id", "title", "summary", "updatedAt", "agentKind"],
  },
  calls: {
    attributesToSearchOn: ["text"],
    attributesToRetrieve: [
      "id",
      "kind",
      "callId",
      "postId",
      "teamSlug",
      "title",
      "text",
      "createdAt",
      "speakerName",
      "speakerProbable",
      "summaryKind",
      "segmentSeq",
      "messageId",
    ],
    federationOptions: { weight: CALL_FEDERATION_WEIGHT },
  },
  importedMessages: {
    attributesToRetrieve: [
      "id",
      "teamId",
      "provider",
      "circle",
      "sourceChannelName",
      "authorName",
      "kind",
      "text",
      "postId",
      "createdAt",
    ],
    federationOptions: { weight: IMPORTED_MESSAGE_FEDERATION_WEIGHT },
  },
};

const SCOPE_INDEXES: Record<SearchScope, readonly SearchIndexName[]> = {
  everything: [
    "members",
    "circles",
    "posts",
    "comments",
    "decisions",
    "assets",
    "assetParts",
    "calls",
    "importedMessages",
    "links",
    "agentConversations",
  ],
  conversations: ["posts", "comments"],
  people: ["members"],
  circles: ["circles"],
  decisions: ["decisions"],
  files: ["assets", "assetParts"],
  calls: ["calls"],
  links: ["links"],
  agentChats: ["agentConversations"],
};

const indexAllowed = (index: SearchIndexName, gates: SearchGates) =>
  (index !== "agentConversations" || gates.agentChats) && (index !== "calls" || gates.calls);

interface MultiSearchOptions {
  token: string;
  query: string;
  scope: SearchScope;
  gates: SearchGates;
  signal?: AbortSignal;
}

export const multiSearch = ({ token, query, scope, gates, signal }: MultiSearchOptions) =>
  federatedSearch({
    queries: SCOPE_INDEXES[scope]
      .filter((index) => indexAllowed(index, gates))
      .map(
        (index): MultiSearchQueryWithFederation => ({
          indexUid: index,
          q: query,
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          showMatchesPosition: true,
          ...INDEX_OPTIONS[index],
          ...(index === "calls" && scope === "everything" && ONE_MOMENT_PER_CALL),
        }),
      ),
    signal,
    token,
  });
