import type { ChatArchiveHrefOptions } from "@/components/chatArchive/archiveProvider";
import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { RecentTarget } from "@/components/search/recentTargets";
import type { SearchScope, SearchSections } from "@/lib/meilisearch/types";

export interface RecordSearchSelection {
  type: "circle" | "member" | "post" | "decision" | "file" | "agent_conversation" | "link";
  circleId?: string;
  memberId?: string;
  postId?: string;
  decisionId?: string;
  fileUploadId?: string;
  agentConversationId?: string;
}

export interface OpenHandlers {
  openCircle: (slug: string) => void;
  openPerson: (memberId: string) => void;
  openPost: (postId: string) => void;
  openReply: (postId: string, replyId: string, parentReplyId?: string) => void;
  openDecision: (postId: string, decisionId: string) => void;
  openFile: (fileUploadId: string, page?: number) => void;
  openVideo: (fileUploadId: string, timeMs?: number) => void;
  openAgent: (id: string) => void;
  openLink: (url: string) => void;
  openChatArchive: (target: ChatArchiveHrefOptions) => void;
}

type SearchHitOf<K extends keyof SearchSections> = SearchSections[K][number];

export type CallHit = SearchHitOf<"calls">;

export interface SearchConversationTarget {
  readonly postId: string;
  readonly teamId?: string;
  readonly replyId?: string;
}

export interface SearchCircleSummary {
  readonly emoji: string | null;
  readonly name: string;
}

export interface SearchRowContext {
  readonly open: OpenHandlers;
  readonly recordSearch: (selection: RecordSearchSelection) => void;
  readonly preloadCircle: (teamId: string) => void;
  readonly preloadPerson: (memberId: string) => void;
  readonly preloadConversation: (target: SearchConversationTarget) => void;
  readonly preloadAgent: (conversationId: string) => void;
  readonly agentTitle: string;
  readonly circlesById: ReadonlyMap<string, SearchCircleSummary>;
  readonly circleNamesBySlug: ReadonlyMap<string, string>;
  readonly openRecap: ((hit: CallHit) => void) | undefined;
  readonly openMirror: (hit: CallHit) => void;
  readonly onShowAllPeople: (signature: string) => void;
  readonly query: string;
  readonly scope: SearchScope;
  readonly agents: boolean;
  readonly onRetry: () => void;
}

export interface FileEntry {
  readonly id: string;
  readonly asset: SearchHitOf<"assets"> | undefined;
  readonly part: SearchHitOf<"assetParts"> | undefined;
}

export type SearchHitItem =
  | { readonly kind: "circle"; readonly key: string; readonly hit: SearchHitOf<"circles"> }
  | { readonly kind: "person"; readonly key: string; readonly hit: SearchHitOf<"members"> }
  | { readonly kind: "post"; readonly key: string; readonly hit: SearchHitOf<"posts"> }
  | { readonly kind: "reply"; readonly key: string; readonly hit: SearchHitOf<"comments"> }
  | {
      readonly kind: "importedMessage";
      readonly key: string;
      readonly hit: SearchHitOf<"importedMessages">;
      readonly provider: ChatArchiveProvider;
    }
  | { readonly kind: "decision"; readonly key: string; readonly hit: SearchHitOf<"decisions"> }
  | { readonly kind: "file"; readonly key: string; readonly entry: FileEntry }
  | { readonly kind: "call"; readonly key: string; readonly hit: SearchHitOf<"calls"> }
  | { readonly kind: "link"; readonly key: string; readonly hit: SearchHitOf<"links"> }
  | {
      readonly kind: "agentChat";
      readonly key: string;
      readonly hit: SearchHitOf<"agentConversations">;
    };

export interface ShowAllPeople {
  readonly count: number;
  readonly signature: string;
}

export interface SearchSectionHeaderItem {
  readonly kind: "sectionHeader";
  readonly key: string;
  readonly title: string;
  readonly showAllPeople?: ShowAllPeople;
}

export type SearchResultItem = SearchSectionHeaderItem | SearchHitItem;

export type SearchAction = "home" | "drafts" | "newConversation" | "newAgentChat";

export type SearchListItem =
  | SearchResultItem
  | { readonly kind: "recentsTop"; readonly key: string }
  | { readonly kind: "recent"; readonly key: string; readonly target: RecentTarget }
  | { readonly kind: "action"; readonly key: string; readonly action: SearchAction }
  | { readonly kind: "noMatches"; readonly key: string }
  | { readonly kind: "error"; readonly key: string };
