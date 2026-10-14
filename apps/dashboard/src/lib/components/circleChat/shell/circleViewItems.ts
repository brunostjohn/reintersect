import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import Blocks from "@lucide/svelte/icons/blocks";
import Files from "@lucide/svelte/icons/files";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Rows3 from "@lucide/svelte/icons/rows-3";
import SquareKanban from "@lucide/svelte/icons/square-kanban";
import Table2 from "@lucide/svelte/icons/table-2";
import { m } from "@reintersect/copy/messages";

interface CircleChatViewItem {
  readonly icon: typeof MessagesSquare;
  readonly label: () => string;
  readonly placeholder: () => string;
}

export const CIRCLE_CHAT_VIEW_ITEMS: Record<CircleChatView, CircleChatViewItem> = {
  chat: {
    icon: MessagesSquare,
    label: m.circle_chat_shell_nav_chat,
    placeholder: m.circle_chat_shell_placeholder_chat,
  },
  conversations: {
    icon: Rows3,
    label: m.circle_chat_shell_nav_conversations,
    placeholder: m.circle_chat_shell_placeholder_conversations,
  },
  board: {
    icon: SquareKanban,
    label: m.circle_chat_shell_nav_board,
    placeholder: m.circle_chat_shell_placeholder_board,
  },
  table: {
    icon: Table2,
    label: m.circle_chat_shell_nav_table,
    placeholder: m.circle_chat_shell_placeholder_table,
  },
  files: {
    icon: Files,
    label: m.circle_chat_shell_nav_files,
    placeholder: m.circle_chat_shell_placeholder_files,
  },
  apps: {
    icon: Blocks,
    label: m.circles_apps_label,
    placeholder: m.circles_apps_empty,
  },
};

export const CIRCLE_CHAT_VIEW_TITLES: Record<
  CircleChatView,
  (inputs: { emoji: string; name: string }) => string
> = {
  chat: m.circles_page_title,
  conversations: m.circle_chat_shell_title_conversations,
  board: m.circle_chat_shell_title_board,
  table: m.circle_chat_shell_title_table,
  files: m.circle_chat_shell_title_files,
  apps: m.circles_apps_page_title,
};
