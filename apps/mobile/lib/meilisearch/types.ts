import type {
  CallsIndexDocument,
  CirclesIndexDocument,
  CommentsSearchDocument,
  DecisionsIndexDocument,
  ImportedMessagesIndexDocument,
  MeiliIndexByName,
  PostsIndexDocument,
  PostsSearchDocument,
} from "@reintersect/effect/types";

export const SEARCH_SCOPES = [
  "everything",
  "conversations",
  "people",
  "circles",
  "decisions",
  "files",
  "calls",
  "links",
  "agentChats",
] as const;
export type SearchScope = (typeof SEARCH_SCOPES)[number];

export interface SearchGates {
  agentChats: boolean;
  calls: boolean;
}

export interface MatchPosition {
  start: number;
  length: number;
}

export interface MatchesPositionHit {
  _matchesPosition?: Partial<Record<string, readonly MatchPosition[]>>;
}

interface SearchDocumentByIndex {
  members: MeiliIndexByName["members"];
  circles: MeiliIndexByName["circles"];
  posts: PostsSearchDocument & Partial<Pick<PostsIndexDocument, "authorName">>;
  comments: CommentsSearchDocument;
  agentConversations: MeiliIndexByName["agentConversations"];
  decisions: Omit<DecisionsIndexDocument, "circle"> & { circle?: CirclesIndexDocument };
  assets: MeiliIndexByName["assets"];
  assetParts: MeiliIndexByName["assetParts"];
  links: MeiliIndexByName["links"];
  calls: CallsIndexDocument;
  importedMessages: Omit<ImportedMessagesIndexDocument, "circle"> & {
    circle: CirclesIndexDocument;
  };
}

export type SearchIndexName = keyof SearchDocumentByIndex;

export type SearchHit = {
  [K in SearchIndexName]: SearchDocumentByIndex[K] &
    MatchesPositionHit & { _federation: { indexUid: K } };
}[SearchIndexName];

export type HitOf<K extends SearchIndexName> = Extract<SearchHit, { _federation: { indexUid: K } }>;

export type SearchSections = { [K in SearchIndexName]: HitOf<K>[] };

export const isHitOf = <K extends SearchIndexName>(hit: SearchHit, indexUid: K): hit is HitOf<K> =>
  hit._federation.indexUid === indexUid;
