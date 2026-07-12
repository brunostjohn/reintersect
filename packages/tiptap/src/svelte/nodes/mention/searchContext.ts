import type { Component } from "svelte";
import type { Mentionable, MentionSuggestionItem } from "@/isomorphic";
import { getContext, setContext } from "svelte";

export interface MentionSearchOptions {
  types?: Mentionable[];
  signal?: AbortSignal;
}

export type MentionSearchFn = (
  query: string,
  options?: MentionSearchOptions,
) => Promise<MentionSuggestionItem[]>;

export interface MentionDetailsProps {
  id: string;
  label: string;
  type: Mentionable;
}

export interface MentionVisualProps {
  id: string;
  label: string;
  type: Mentionable;
  imageUrl?: string | null;
  emoji?: string | null;
  size: "chip" | "suggestion";
}

export interface MentionAdapter {
  search: MentionSearchFn;
  details: Component<MentionDetailsProps>;
  visual: Component<MentionVisualProps>;
  readonly highlightedPersonId?: string;
}

const MENTION_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/mention-adapter");

export const setMentionAdapter = (adapter: MentionAdapter): void => {
  setContext(MENTION_ADAPTER_KEY, adapter);
};

export const getMentionAdapter = (): MentionAdapter | undefined =>
  getContext<MentionAdapter | undefined>(MENTION_ADAPTER_KEY);
