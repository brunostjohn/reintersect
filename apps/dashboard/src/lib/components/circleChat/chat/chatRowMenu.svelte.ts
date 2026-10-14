import type { ChatMenuRow } from "$lib/components/circleChat/types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";
import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
import { editDrafts } from "$lib/stores/editDrafts.svelte";

const CHAT_ROW_MENU_KEY = Symbol("chat-row-menu");

const CHAT_ROW_ATTRIBUTES = ["data-chat-message", "data-chat-anchor"] as const;

interface ChatRowMenuOptions {
  readonly editKey: (messageId: string) => string;
  readonly rowAttribute?: string | ReadonlyArray<string>;
}

export class ChatRowMenu extends ListRowMenu<ChatMenuRow> {
  deleting = $state<string | null>(null);

  constructor({ editKey, rowAttribute = CHAT_ROW_ATTRIBUTES }: ChatRowMenuOptions) {
    super({
      rowAttribute,
      blocked: (row, id) => row.kind === "message" && editDrafts.has(editKey(id)),
      accepts: shouldOpenRichContentContextMenu,
    });
  }

  confirmDelete = (messageId: string) => {
    this.deleting = messageId;
  };
}

export const provideChatRowMenu = (options: ChatRowMenuOptions) =>
  setContext(CHAT_ROW_MENU_KEY, new ChatRowMenu(options));

export const useChatRowMenu = () => getContext<ChatRowMenu | undefined>(CHAT_ROW_MENU_KEY);
