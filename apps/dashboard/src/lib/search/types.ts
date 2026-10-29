import type { StoryPhase } from "@reintersect/effect/schema";
import type {
  AssetKind,
  AssetPartKindSchema,
  CallSummaryDocumentKind,
  ImportedMessageProvider,
  MeiliIndexName,
} from "@reintersect/effect/types";
import type { Component } from "svelte";
import type { ExternalPeerKind } from "$lib/identity/actorIdentity";

export type SearchKind =
  | "post"
  | "reply"
  | "member"
  | "circle"
  | "decision"
  | "file"
  | "agentConversation"
  | "call"
  | "callTurn"
  | "link"
  | "importedMessage"
  | "directMessage"
  | "appObject"
  | "story"
  | "action"
  | "askAgent";

export type SearchCategory =
  | "everything"
  | "conversations"
  | "people"
  | "circles"
  | "decisions"
  | "stories"
  | "files"
  | "calls"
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

export interface InternalSearchAuthor {
  kind: "member" | "app" | "imported" | "agent";
  name: string;
  avatarUrl: string | null;
}

export interface ExternalSearchAuthor {
  kind: "external";
  name: string;
  avatarUrl: string | null;
  workspaceName: string | null;
  peerKind: ExternalPeerKind | null;
}

export type SearchAuthor = InternalSearchAuthor | ExternalSearchAuthor;

export interface PostSearchResult extends SearchResultBase<"post"> {
  teamId: string;
  circleSlug: string;
  circleEmoji: string | null;
  circleName: string;
  author: SearchAuthor | null;
  derived?: boolean;
  decidedAt?: number;
}

export interface ReplySearchResult extends SearchResultBase<"reply"> {
  teamId: string;
  postId?: string;
  parentReplyId?: string;
  postTitle?: string;
  chat: boolean;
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
  teamId: string;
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

export interface CallSearchResult extends SearchResultBase<"call"> {
  postId: string;
  circleSlug: string;
  circleName: string | null;
  startedAt: number | null;
  mirrored: boolean;
}

export type CallMomentMatch =
  | { readonly part: "turn"; readonly seq: number; readonly speaker: string | null }
  | { readonly part: "chat"; readonly messageId: string; readonly author: string | null }
  | {
      readonly part: "summary";
      readonly seq: number | null;
      readonly summaryKind: CallSummaryDocumentKind;
    };

export interface CallTurnSearchResult extends SearchResultBase<"callTurn"> {
  callId: string;
  callTitle: string;
  postId: string;
  circleSlug: string;
  circleName: string | null;
  moment: CallMomentMatch;
  saidAt: number;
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

export interface ImportedMessageSearchResult extends SearchResultBase<"importedMessage"> {
  provider: ImportedMessageProvider;
  channelName: string;
  circleSlug: string;
  circleEmoji: string | null;
  circleName: string;
  author: SearchAuthor | null;
  createdAt: number;
  postId?: string;
}

export interface DirectMessageSearchResult extends SearchResultBase<"directMessage"> {
  partnerId: string;
  mine: boolean;
  createdAt: number;
}

export interface PaletteApp {
  installId: string;
  appId: string;
  name: string;
  iconAssetId: string | null;
}

export type PaletteAppsByInstall = ReadonlyMap<string, PaletteApp>;

export interface AppObjectSearchResult extends SearchResultBase<"appObject"> {
  url: string;
  subtitle: string | null;
  appId: string;
  appName: string;
  appIconAssetId: string | null;
}

export interface StorySearchResult extends SearchResultBase<"story"> {
  emoji: string | null;
  phase: StoryPhase;
  whereStands: string | null;
  lockLabel: string | null;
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
  | CallSearchResult
  | CallTurnSearchResult
  | LinkSearchResult
  | ImportedMessageSearchResult
  | DirectMessageSearchResult
  | AppObjectSearchResult
  | StorySearchResult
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
  | "calls"
  | "links"
  | "importedMessages"
  | "directMessages"
  | "appObjects"
  | "stories"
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
