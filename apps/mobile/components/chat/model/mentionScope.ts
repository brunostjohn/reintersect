import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";

export type ChatMentionScope =
  | { readonly kind: "circle"; readonly teamId: string }
  | { readonly kind: "direct"; readonly partnerId: string };

export type ChatMentionSurface = "circle_chat" | "circle_chat_pane" | "dm";

export interface ChatReintersectMention {
  readonly surface: ChatMentionSurface;
  readonly hidden: boolean;
  readonly resolved: boolean;
}

export const inDirectMessageScope = (
  items: ReadonlyArray<MentionSuggestionItem>,
  partnerId: string,
) => Array.filter(items, ({ type, id }) => type !== "person" || id === partnerId);
