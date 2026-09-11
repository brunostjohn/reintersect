<script lang="ts" module>
  export type LucideIconId =
    | "arrow-left"
    | "arrow-up"
    | "arrow-up-right"
    | "bell"
    | "book-open"
    | "bot"
    | "check"
    | "check-check"
    | "chevron-down"
    | "chevron-right"
    | "chevrons-up-down"
    | "circle"
    | "circle-check-big"
    | "copy"
    | "corner-up-left"
    | "download"
    | "ellipsis"
    | "file"
    | "file-code"
    | "file-text"
    | "folder-open"
    | "gavel"
    | "git-pull-request"
    | "github"
    | "house"
    | "link-2"
    | "list-todo"
    | "loader-circle"
    | "message-circle-reply"
    | "panel-left"
    | "paperclip"
    | "pen-line"
    | "plus"
    | "refresh-cw"
    | "rotate-ccw"
    | "search"
    | "send"
    | "send-horizontal"
    | "settings"
    | "smile-plus"
    | "square"
    | "square-terminal"
    | "trash"
    | "users"
    | "x";

  export const LUCIDE_ICON_IDS: readonly LucideIconId[] = [
    "arrow-left",
    "arrow-up",
    "arrow-up-right",
    "bell",
    "book-open",
    "bot",
    "check",
    "check-check",
    "chevron-down",
    "chevron-right",
    "chevrons-up-down",
    "circle",
    "circle-check-big",
    "copy",
    "corner-up-left",
    "download",
    "ellipsis",
    "file",
    "file-code",
    "file-text",
    "folder-open",
    "gavel",
    "git-pull-request",
    "github",
    "house",
    "link-2",
    "list-todo",
    "loader-circle",
    "message-circle-reply",
    "panel-left",
    "paperclip",
    "pen-line",
    "plus",
    "refresh-cw",
    "rotate-ccw",
    "search",
    "send",
    "send-horizontal",
    "settings",
    "smile-plus",
    "square",
    "square-terminal",
    "trash",
    "users",
    "x",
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
