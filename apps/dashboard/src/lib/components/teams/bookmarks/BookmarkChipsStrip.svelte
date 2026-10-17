<script lang="ts">
  import type { BookmarkRow } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import BookmarkFolderDrawer from "./BookmarkFolderDrawer.svelte";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import { openAddBookmarkDialog } from "./bookmarkDialogState.svelte";
  import { siblingsOf } from "./bookmarkTree";
  import { useCircleBookmarks } from "./useCircleBookmarks.svelte";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
    class?: string;
  }

  const { teamId, rows, canManage, class: className }: Props = $props();

  const bookmarks = useCircleBookmarks(() => ({ teamId, rows }));

  const CHIP_CLASS =
    "inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-border/70 px-2.5 text-sm text-foreground/90 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:gap-1.5 sm:px-2 sm:text-[13px]";
  const originOf = Option.liftThrowable((href: string) => new URL(href).origin);

  let folderId = $state<string | null>(null);
  let drawerOpen = $state(false);

  const rootRows = $derived(siblingsOf({ rows, parentId: null }));
  const atLimit = $derived(rows.length >= TEAM_BOOKMARK_LIMIT);
  const folder = $derived(rows.find((row) => row.id === folderId) ?? null);

  const isSameOrigin = (href: string | null) =>
    href !== null && Option.contains(originOf(href), page.url.origin);

  const captureOpened = (row: BookmarkRow) => {
    analytics.capture("circle_bookmark_opened", {
      target_circle_id: teamId,
      bookmark_id: row.id,
      bookmark_surface: "chips",
    });
  };

  const openFolder = (id: string) => {
    folderId = id;
    drawerOpen = true;
  };
</script>

{#if rows.length > 0}
  <nav aria-label={m.circles_bookmarks_list_label()} class={className}>
    <ul
      class="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5"
    >
      {#each rootRows as row (row.id)}
        <li class="shrink-0">
          {#if row.kind === "folder"}
            <button
              type="button"
              class={CHIP_CLASS}
              aria-haspopup="dialog"
              onclick={() => openFolder(row.id)}
            >
              <BookmarkIcon emoji={row.emoji} kind="folder" class="size-4" />
              <span class="max-w-[20ch] truncate">{row.name}</span>
              <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
            </button>
          {:else}
            {@const sameOrigin = isSameOrigin(row.href)}
            <a
              href={row.href ?? undefined}
              class={CHIP_CLASS}
              target={sameOrigin ? undefined : "_blank"}
              rel={sameOrigin ? undefined : "noreferrer"}
              onclick={() => captureOpened(row)}
            >
              <BookmarkIcon
                emoji={row.emoji}
                kind="link"
                favicon={bookmarks.faviconFor(row.href)}
                class="size-4"
              />
              <span class="max-w-[20ch] truncate">{row.name}</span>
            </a>
          {/if}
        </li>
      {/each}
      {#if canManage}
        <li class="shrink-0">
          <button
            type="button"
            class={cn(
              CHIP_CLASS,
              "size-8 justify-center px-0 text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent sm:size-7 sm:px-0",
            )}
            aria-label={m.circles_bookmarks_add()}
            disabled={atLimit}
            title={atLimit
              ? m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT })
              : undefined}
            onclick={() => openAddBookmarkDialog({ teamId, parentId: null })}
          >
            <Plus class="size-3.5" aria-hidden="true" />
          </button>
        </li>
      {/if}
    </ul>
  </nav>

  <BookmarkFolderDrawer
    {teamId}
    {folder}
    {rows}
    open={drawerOpen && folder !== null}
    onOpenChange={(value) => (drawerOpen = value)}
  />
{/if}
