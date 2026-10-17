import type { MentionSuggestionItem, SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type { RefObject } from "react";
import type { EnrichedTextInputInstance, EnrichedTextInputProps } from "react-native-enriched-html";
import type { ChatMentionScope } from "@/components/chat/model/mentionScope";
import type { ReintersectMentionSurface } from "@/hooks/editor/useReintersectMention";
import {
  MENTION_ATTR_CONTEXT_LABEL,
  MENTION_ATTR_EMOJI,
  MENTION_ATTR_ID,
  MENTION_ATTR_ITEM_TYPE,
  MENTION_INDICATOR,
  mentionEditorText,
} from "@reintersect/tiptap/enriched";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { inDirectMessageScope } from "@/components/chat/model/mentionScope";
import { useReintersectMention } from "@/hooks/editor/useReintersectMention";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMeilisearchToken } from "@/hooks/useMeilisearchToken";
import { searchMentions } from "@/lib/mentionSearch";

const SEARCH_DEBOUNCE_MS = 200;

export interface MentionSuggestionsState {
  readonly active: boolean;
  readonly candidates: readonly MentionSuggestionItem[];
  readonly typeFilter: SearchableMentionable | null;
  readonly setTypeFilter: (type: SearchableMentionable | null) => void;
  readonly select: (candidate: MentionSuggestionItem) => void;
  readonly prepare: () => void;
  readonly mentionProps: Pick<
    EnrichedTextInputProps,
    "mentionIndicators" | "onChangeMention" | "onEndMention" | "onStartMention"
  >;
}

export interface UseMentionSuggestionsOptions {
  readonly editorRef: RefObject<EnrichedTextInputInstance | null>;
  readonly reintersectSurface?: ReintersectMentionSurface;
  readonly scope?: ChatMentionScope;
}

const scoped = (items: readonly MentionSuggestionItem[], scope: ChatMentionScope | undefined) =>
  scope?.kind === "direct" ? inDirectMessageScope(items, scope.partnerId) : items;

export const useMentionSuggestions = ({
  editorRef,
  reintersectSurface,
  scope,
}: UseMentionSuggestionsOptions): MentionSuggestionsState => {
  const [armed, setArmed] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<SearchableMentionable | null>(null);
  const reintersect = useReintersectMention({ surface: reintersectSurface, armed });
  const debouncedQuery = useDebouncedValue(query ?? "", SEARCH_DEBOUNCE_MS);
  const active = query !== null;

  const { activeMemberId, token } = useMeilisearchToken({ enabled: armed });

  const prepare = () => setArmed(true);

  const searchFor = (text: string) => {
    setArmed(true);
    setQuery(text);
  };

  const endSession = () => {
    setQuery(null);
    setTypeFilter(null);
  };

  const suggestionsQuery = useQuery({
    enabled: active && token !== undefined && activeMemberId !== undefined,
    placeholderData: (previousData: MentionSuggestionItem[] | undefined, previousQuery) =>
      previousQuery?.queryKey[1] === activeMemberId ? previousData : undefined,
    queryKey: ["mentionSearch", activeMemberId, debouncedQuery, typeFilter],
    queryFn: ({ signal }) => {
      if (token === undefined) throw new Error("Missing search token");
      return searchMentions({
        excludeMemberId: activeMemberId,
        query: debouncedQuery,
        signal,
        token,
        type: typeFilter,
      });
    },
  });

  const candidates =
    query === null
      ? []
      : [...reintersect.pinned(query, typeFilter), ...scoped(suggestionsQuery.data ?? [], scope)];

  const select = (candidate: MentionSuggestionItem) => {
    if (candidate.type === "reintersect") reintersect.onInserted();
    editorRef.current?.setMention(
      MENTION_INDICATOR,
      mentionEditorText(candidate.text, candidate.type),
      {
        [MENTION_ATTR_ID]: candidate.id,
        [MENTION_ATTR_ITEM_TYPE]: candidate.type,
        ...(candidate.emoji ? { [MENTION_ATTR_EMOJI]: candidate.emoji } : {}),
        ...(candidate.contextLabel ? { [MENTION_ATTR_CONTEXT_LABEL]: candidate.contextLabel } : {}),
      },
    );
    endSession();
  };

  const mentionProps: MentionSuggestionsState["mentionProps"] = {
    mentionIndicators: [MENTION_INDICATOR],
    onChangeMention: ({ text }) => searchFor(text),
    onEndMention: endSession,
    onStartMention: () => searchFor(""),
  };

  return { active, candidates, mentionProps, prepare, select, setTypeFilter, typeFilter };
};
