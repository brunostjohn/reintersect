import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import { MATCH_EXACT, MATCH_WORD_PREFIX, matchQuality } from "$lib/search/textMatch";

type RankedText = Pick<MentionSuggestionItem, "text">;

export const PERSON_FRECENCY_BOOST = 150;

export const matchPriority = ({ text }: RankedText, query: string) =>
  MATCH_EXACT - matchQuality(text, query);

export const relevanceTier = ({ text }: RankedText, query: string) => {
  const quality = matchQuality(text, query);

  if (quality === MATCH_EXACT) return 0;
  if (quality >= MATCH_WORD_PREFIX) return 1;
  return 2;
};
