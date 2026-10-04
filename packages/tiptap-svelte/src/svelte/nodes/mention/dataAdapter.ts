import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { MentionStatus } from "./mentionStatus";
import type { MentionDataAdapter } from "./types";
import { getContext, setContext } from "svelte";

const MENTION_DATA_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/mention-data-adapter",
);

export const setMentionDataAdapter = (adapter: MentionDataAdapter) =>
  setContext(MENTION_DATA_ADAPTER_KEY, adapter);

export const useMentionDataAdapter = () =>
  getContext<MentionDataAdapter | undefined>(MENTION_DATA_ADAPTER_KEY);

const always = () => true;

export const mentionStatusOf = <T>(
  query: ReactiveQuery<T>,
  resolved: (data: T) => boolean = always,
): MentionStatus => {
  if (query.status === "error") return "error";
  if (query.status === "notFound") return "unavailable";
  if (query.current !== undefined && resolved(query.current)) return "available";

  return "loading";
};
