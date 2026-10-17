<script module lang="ts">
  const ROW_CLASS =
    "flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] leading-5 text-foreground no-underline transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
</script>

<script lang="ts">
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import { SvelteSet } from "svelte/reactivity";
  import { analytics } from "$lib/analytics";
  import { openAddBookmarkDialog } from "$lib/components/teams/bookmarks";
  import BookmarkIcon from "$lib/components/teams/bookmarks/BookmarkIcon.svelte";
  import { flattenTree } from "$lib/components/teams/bookmarks/bookmarkTree";
  import { useCircleBookmarks } from "$lib/components/teams/bookmarks/useCircleBookmarks.svelte";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
    onnavigate: () => void;
  }

  const { teamId, rows, canManage, onnavigate }: Props = $props();

  const bookmarks = useCircleBookmarks(() => ({ teamId, rows }));
  const expanded = new SvelteSet<string>();

  const flat = $derived(flattenTree({ rows, expanded }));

  const toggle = (id: string) => {
    if (!expanded.delete(id)) expanded.add(id);
  };

  const opened = (row: BookmarkRow) => {
    analytics.capture("circle_bookmark_opened", {
      target_circle_id: teamId,
      bookmark_id: row.id,
      bookmark_surface: "header",
    });
    onnavigate();
  };

  const addBookmark = () => {
    onnavigate();
    openAddBookmarkDialog({ teamId, parentId: null });
  };
</script>

{#if rows.length === 0}
  <p class="px-2 py-1.5 text-[13px] leading-5 text-muted-foreground" data-circle-bookmarks-empty="">
    {m.circle_about_bookmarks_empty()}
  </p>
{:else}
  <ul class="flex flex-col" aria-label={m.circles_bookmarks_list_label()}>
    {#each flat as { row, depth } (row.id)}
      <li>
        {#if row.kind === "folder"}
          <button
            type="button"
            class={ROW_CLASS}
            aria-expanded={expanded.has(row.id)}
            onclick={() => toggle(row.id)}
          >
            <BookmarkIcon emoji={row.emoji} kind="folder" expanded={expanded.has(row.id)} />
            <span class="min-w-0 flex-1 truncate">{row.name}</span>
            <ChevronRight
              class={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                expanded.has(row.id) && "rotate-90",
              )}
              aria-hidden="true"
            />
          </button>
        {:else}
          <a
            href={row.href ?? undefined}
            target="_blank"
            rel="noreferrer"
            class={cn(ROW_CLASS, depth === 1 && "pl-9")}
            data-circle-bookmark-link={row.id}
            onclick={() => opened(row)}
          >
            <BookmarkIcon emoji={row.emoji} kind="link" favicon={bookmarks.faviconFor(row.href)} />
            <span class="min-w-0 flex-1 truncate">{row.name}</span>
          </a>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

{#if canManage}
  <button
    type="button"
    class={cn(
      ROW_CLASS,
      "text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
    )}
    disabled={bookmarks.atLimit}
    title={bookmarks.atLimit
      ? m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT })
      : undefined}
    data-circle-bookmarks-add=""
    onclick={addBookmark}
  >
    <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
      <Plus class="size-3.5" />
    </span>
    <span>{m.circles_bookmarks_add()}</span>
  </button>
{/if}
