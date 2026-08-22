import type { Mentionable, MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import { getContext, setContext } from "svelte";

export interface MentionSearchOptions {
  types?: Mentionable[];
  signal?: AbortSignal;
}

export type MentionSearchFn = (
  query: string,
  options?: MentionSearchOptions,
) => Promise<MentionSuggestionItem[]>;

export type MentionImageResolver = (image?: string | null) => string | undefined;

export interface MentionDefaultItems {
  items: MentionSuggestionItem[];
  loading: boolean;
}

export interface MentionAdapter {
  getDefaultItems?: () => MentionDefaultItems;
  search: MentionSearchFn;
  imageResolver: MentionImageResolver;
}

const MENTION_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/mention-adapter");

export const setMentionAdapter = (adapter: MentionAdapter): void => {
  setContext(MENTION_ADAPTER_KEY, adapter);
};

export const useMentionAdapter = (): MentionAdapter => {
  const adapter = getContext<MentionAdapter | undefined>(MENTION_ADAPTER_KEY);
  if (!adapter) {
    throw new Error("useMentionAdapter must be used beneath setMentionAdapter");
  }
  return adapter;
};
