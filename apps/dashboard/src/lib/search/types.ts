import type { AssetKind, AssetPartKindSchema, MeiliIndexName } from "@reintersect/effect/types";
import type { Component } from "svelte";

export type SearchKind =
  | "post"
  | "reply"
  | "member"
  | "circle"
  | "decision"
  | "file"
  | "agentConversation"
  | "link"
  | "slackMessage"
  | "action"
  | "askAgent";

export type SearchCategory =
  | "everything"
  | "conversations"
  | "people"
  | "circles"
  | "decisions"
  | "files"
  | "links"
  | "agentChats";

export type SearchMode = "instant" | "keyword" | "hybrid";

export type ResultKey = `${SearchKind}:${string}`;

export type ResultTier = -1 | 0 | 1 | 2;

export interface SnippetToken {
  text: string;
  highlighted: boolean;
}

export interface SearchResultBase<Kind extends SearchKind> {
  key: ResultKey;
  kind: Kind;
  id: string;
  title: string;
  context: string;
  meiliScore?: number;
  snippet?: SnippetToken[];
}

export interface SearchAuthor {
  kind: "member" | "app" | "imported" | "agent";
  name: string;
  avatarUrl: string | null;
}

export interface PostSearchResult extends SearchResultBase<"post"> {
  circleSlug: string;
  circleEmoji: string | null;
  circleName: string;
  author: SearchAuthor | null;
  decidedAt?: number;
}

export interface ReplySearchResult extends SearchResultBase<"reply"> {
  postId: string;
  parentReplyId?: string;
  postTitle: string;
  circleSlug: string;
  circleEmoji: string | null;
  circleName: string;
  author: SearchAuthor | null;
}

export interface MemberSearchResult extends SearchResultBase<"member"> {
  subtitle: string | null;
}

export interface CircleSearchResult extends SearchResultBase<"circle"> {
  slug: string;
  emoji: string | null;
}

export interface DecisionSearchResult extends SearchResultBase<"decision"> {
  postId: string;
  decisionId?: string;
  circleSlug: string;
  circleName: string;
}

export interface FileSearchPart {
  kind: typeof AssetPartKindSchema.Type;
  number: number;
  label: string;
  startMs?: number;
}

export interface FileSearchResult extends SearchResultBase<"file"> {
  mimeType: string;
  assetKind: AssetKind;
  caption: string | null;
  postId?: string;
  commentId?: string;
  commentParentId?: string;
  conversationId?: string;
  circleSlug?: string;
  circleName?: string;
  thumbnailUrl?: string;
  part?: FileSearchPart;
  durationMs?: number;
}

export interface AgentConversationSearchResult extends SearchResultBase<"agentConversation"> {
  lastMessageAt: number | null;
}

export interface LinkSearchResult extends SearchResultBase<"link"> {
  url: string;
  host: string;
  siteName: string;
  excerpt?: string;
  webPageId: string;
  connectorResourceId: string;
  thumbnailUrl?: string;
  favicon?: { id: string; key: string };
}

export interface SlackMessageSearchResult extends SearchResultBase<"slackMessage"> {
  channelName: string;
  circleSlug: string;
  circleEmoji: string | null;
  circleName: string;
  author: SearchAuthor | null;
  createdAt: number;
  postId?: string;
}

export interface ActionSearchResult extends SearchResultBase<"action"> {
  path: string[];
  icon: Component;
  emoji?: string;
  avatarId?: string;
  aliases: string[];
  shortcut?: string;
  run: () => void;
}

export type AskAgentSearchResult = SearchResultBase<"askAgent">;

export type SearchResult =
  | PostSearchResult
  | ReplySearchResult
  | MemberSearchResult
  | CircleSearchResult
  | DecisionSearchResult
  | FileSearchResult
  | AgentConversationSearchResult
  | LinkSearchResult
  | SlackMessageSearchResult
  | ActionSearchResult
  | AskAgentSearchResult;

export type PaletteIndex = Extract<
  MeiliIndexName,
  | "posts"
  | "comments"
  | "members"
  | "circles"
  | "decisions"
  | "assets"
  | "assetParts"
  | "agentConversations"
  | "links"
  | "slackMessages"
>;

export interface RankedResult {
  result: SearchResult;
  tier: ResultTier;
  score: number;
  order: number;
}

export interface SearchCategoryDefinition {
  id: SearchCategory;
  label: string;
  kinds: SearchKind[];
  meiliIndexes: PaletteIndex[];
}

export const resultKey = (kind: SearchKind, id: string): ResultKey => `${kind}:${id}`;
