import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";

export const matchPriority = ({ text }: Pick<MentionSuggestionItem, "text">, query: string) => {
  const normalizedText = text.trim().toLocaleLowerCase();
  const normalizedQuery = query.trim().toLocaleLowerCase();

  if (normalizedText === normalizedQuery) return 0;
  if (normalizedText.startsWith(normalizedQuery)) return 1;
  return 2;
};
