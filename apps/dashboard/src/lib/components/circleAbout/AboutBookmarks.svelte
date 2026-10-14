<script lang="ts">
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { openAddBookmarkDialog } from "$lib/components/teams/bookmarks";
  import { BOOKMARK_ADD_ROW_CLASS } from "$lib/components/teams/bookmarks/bookmarkRowStyles";
  import CircleBookmarks from "$lib/components/teams/bookmarks/CircleBookmarks.svelte";
  import AboutSection from "./AboutSection.svelte";
  import { bookmarkLinkCount } from "./aboutBookmarks";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
  }

  const { teamId, rows, canManage }: Props = $props();
</script>

<AboutSection name="bookmarks" label={m.circles_bookmarks_title()} count={bookmarkLinkCount(rows)}>
  {#if rows.length === 0}
    <p class="text-[13px] leading-5 text-muted-foreground" data-circle-about-bookmarks-empty="">
      {m.circle_about_bookmarks_empty()}
    </p>
    {#if canManage}
      <button
        type="button"
        class="{BOOKMARK_ADD_ROW_CLASS} mt-1"
        onclick={() => openAddBookmarkDialog({ teamId, parentId: null })}
      >
        <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
          <Plus class="size-3.5" />
        </span>
        <span>{m.circles_bookmarks_add()}</span>
      </button>
    {/if}
  {:else}
    {#key teamId}
      <CircleBookmarks
        {teamId}
        {rows}
        {canManage}
        showTitle={false}
        surface="about"
        actionsVisible
        class="mb-0"
      />
    {/key}
  {/if}
</AboutSection>
