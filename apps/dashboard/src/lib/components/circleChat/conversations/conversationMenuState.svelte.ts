import type { ConversationCard } from "$lib/components/circleChat/types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const CONVERSATION_LIST_MENU_KEY = Symbol("conversation-list-menu");

export interface ConversationMenuRow {
  readonly card: ConversationCard;
  readonly hasDecision: boolean;
  readonly renaming: boolean;
  readonly rename: () => void;
}

export const provideConversationListMenu = () =>
  setContext(
    CONVERSATION_LIST_MENU_KEY,
    new ListRowMenu<ConversationMenuRow>({
      rowAttribute: "data-conversation-row",
      blocked: (row) => row.renaming,
    }),
  );

export const useConversationListMenu = () =>
  getContext<ListRowMenu<ConversationMenuRow>>(CONVERSATION_LIST_MENU_KEY);
