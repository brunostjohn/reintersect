import type {
  Mentionable,
  MentionSuggestionItem,
  makeMentionNode,
} from "@reintersect/tiptap/isomorphic";
import type { NavigationTarget } from "#svelte/navigation/types.ts";
import { getContext, setContext } from "svelte";

export interface MentionSearchOptions {
  types?: Mentionable[];
  signal?: AbortSignal;
}

export type MentionSearchFn = (
  query: string,
  options?: MentionSearchOptions,
) => Promise<MentionSuggestionItem[]>;

export type MentionInstantFn = (
  query: string,
  options?: Pick<MentionSearchOptions, "types">,
) => MentionSuggestionItem[];

export type MentionImageResolver = (image?: string | null) => string | undefined;

export interface MentionImageSource {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
}

export type MentionImageSrcsetResolver = (source: MentionImageSource) => string | undefined;
export type MentionToolkitLogoResolver = (slug: string) => string | undefined;

export type MentionLinkNode = ReturnType<typeof makeMentionNode>;

export type MentionLinkResolver = (url: URL) => Promise<MentionLinkNode | undefined> | undefined;

export interface MentionDefaultItems {
  items: MentionSuggestionItem[];
  loading: boolean;
}

export interface MentionMemoryFactsShown {
  entityKind: "member" | "circle";
  factCount: number;
}

export interface MentionMemoryFactsAdapter {
  enabled: boolean;
  noun: string;
  onShown?: (outcome: MentionMemoryFactsShown) => void;
}

export interface MentionConversationMentionsAdapter {
  enabled: boolean;
}

export interface MentionAdapter {
  prefetchNavigation?: (getTarget: () => NavigationTarget | undefined) => void;
  conversationMentions?: MentionConversationMentionsAdapter;
  getDefaultItems?: () => MentionDefaultItems;
  onMentionInserted?: (itemType: Mentionable) => void;
  memoryFacts?: MentionMemoryFactsAdapter;
  resolveLink?: MentionLinkResolver;
  search: MentionSearchFn;
  instant?: MentionInstantFn;
  imageResolver: MentionImageResolver;
  imageSrcsetResolver?: MentionImageSrcsetResolver;
  toolkitLogoResolver?: MentionToolkitLogoResolver;
  onSelect?: (item: MentionSuggestionItem, query: string) => void;
}

const MENTION_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/mention-adapter");

export const setMentionAdapter = (adapter: MentionAdapter): void => {
  setContext(MENTION_ADAPTER_KEY, adapter);
};

export const getMentionAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(MENTION_ADAPTER_KEY) as MentionAdapter | undefined;

export const useOptionalMentionAdapter = (): MentionAdapter | undefined =>
  getContext<MentionAdapter | undefined>(MENTION_ADAPTER_KEY);

export const useMentionAdapter = (): MentionAdapter => {
  const adapter = useOptionalMentionAdapter();
  if (!adapter) {
    throw new Error("useMentionAdapter must be used beneath setMentionAdapter");
  }
  return adapter;
};
