<script lang="ts" module>
  export type LucideIconId =
    | "arrow-left"
    | "arrow-up"
    | "arrow-up-right"
    | "at-sign"
    | "bell"
    | "blocks"
    | "book-open"
    | "bookmark"
    | "bot"
    | "brain"
    | "calendar"
    | "check"
    | "check-check"
    | "chevron-down"
    | "chevron-right"
    | "chevrons-left-right"
    | "chevrons-up-down"
    | "circle"
    | "circle-alert"
    | "circle-check"
    | "circle-check-big"
    | "circle-dashed"
    | "code"
    | "contrast"
    | "copy"
    | "corner-down-right"
    | "corner-up-left"
    | "download"
    | "ellipsis"
    | "external-link"
    | "eye"
    | "file"
    | "file-check"
    | "file-code"
    | "file-spreadsheet"
    | "file-text"
    | "folder-open"
    | "gavel"
    | "git-branch"
    | "git-merge"
    | "git-pull-request"
    | "github"
    | "handshake"
    | "history"
    | "hourglass"
    | "house"
    | "image-plus"
    | "info"
    | "link"
    | "link-2"
    | "list-filter"
    | "list-todo"
    | "loader-circle"
    | "lock"
    | "mail"
    | "message-circle"
    | "message-circle-reply"
    | "message-square"
    | "messages-square"
    | "panel-left"
    | "panel-right"
    | "panel-right-open"
    | "paperclip"
    | "pause"
    | "pen-line"
    | "pencil"
    | "phone"
    | "play"
    | "plug"
    | "plus"
    | "refresh-cw"
    | "rotate-ccw"
    | "rows-3"
    | "search"
    | "send"
    | "send-horizontal"
    | "settings"
    | "share"
    | "smile-plus"
    | "sparkles"
    | "square"
    | "square-kanban"
    | "square-pen"
    | "square-terminal"
    | "sticker"
    | "table-2"
    | "terminal"
    | "trash"
    | "users"
    | "x"
    | "zap";

  export const LUCIDE_ICON_IDS: readonly LucideIconId[] = [
    "arrow-left",
    "arrow-up",
    "arrow-up-right",
    "at-sign",
    "bell",
    "blocks",
    "book-open",
    "bookmark",
    "bot",
    "brain",
    "calendar",
    "check",
    "check-check",
    "chevron-down",
    "chevron-right",
    "chevrons-left-right",
    "chevrons-up-down",
    "circle",
    "circle-alert",
    "circle-check",
    "circle-check-big",
    "circle-dashed",
    "code",
    "contrast",
    "copy",
    "corner-down-right",
    "corner-up-left",
    "download",
    "ellipsis",
    "external-link",
    "eye",
    "file",
    "file-check",
    "file-code",
    "file-spreadsheet",
    "file-text",
    "folder-open",
    "gavel",
    "git-branch",
    "git-merge",
    "git-pull-request",
    "github",
    "handshake",
    "history",
    "hourglass",
    "house",
    "image-plus",
    "info",
    "link",
    "link-2",
    "list-filter",
    "list-todo",
    "loader-circle",
    "lock",
    "mail",
    "message-circle",
    "message-circle-reply",
    "message-square",
    "messages-square",
    "panel-left",
    "panel-right",
    "panel-right-open",
    "paperclip",
    "pause",
    "pen-line",
    "pencil",
    "phone",
    "play",
    "plug",
    "plus",
    "refresh-cw",
    "rotate-ccw",
    "rows-3",
    "search",
    "send",
    "send-horizontal",
    "settings",
    "share",
    "smile-plus",
    "sparkles",
    "square",
    "square-kanban",
    "square-pen",
    "square-terminal",
    "sticker",
    "table-2",
    "terminal",
    "trash",
    "users",
    "x",
    "zap",
  ];
</script>

<script lang="ts">
  import type { SVGAttributes } from "svelte/elements";
  import { base } from "$app/paths";

  interface Props extends Omit<SVGAttributes<SVGSVGElement>, "id"> {
    id: LucideIconId;
    size?: number | string;
    strokeWidth?: number | string;
  }

  const { id, size = 24, strokeWidth = 2, class: className, ...rest }: Props = $props();

  const href = $derived(`${base}/lucide.svg#${id}`);
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  class={["lucide-icon lucide", `lucide-${id}`, className]}
  aria-hidden="true"
  {...rest}
>
  <use {href}></use>
</svg>
