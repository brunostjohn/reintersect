<script lang="ts">
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { openAddBookmarkDialog } from "$lib/components/teams/bookmarks";
  import CircleBookmarks from "$lib/components/teams/bookmarks/CircleBookmarks.svelte";
  import AboutSection from "./AboutSection.svelte";
  import { bookmarkLinkCount } from "./aboutBookmarks";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
  }

  const { teamId, rows, canManage }: Props = $props();

  const atLimit = $derived(rows.length >= TEAM_BOOKMARK_LIMIT);
</script>

<AboutSection name="bookmarks" label={m.circles_bookmarks_title()} count={bookmarkLinkCount(rows)}>
  {#snippet actions()}
    {#if canManage}
      <Button
        variant="ghost"
        size="icon"
        class="size-7 text-muted-foreground hover:text-foreground"
        aria-label={m.circles_bookmarks_add()}
        title={atLimit
          ? m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT })
          : m.circles_bookmarks_add()}
        disabled={atLimit}
        onclick={() => openAddBookmarkDialog({ teamId, parentId: null })}
      >
        <Plus class="size-4" aria-hidden="true" />
      </Button>
    {/if}
  {/snippet}

  {#if rows.length === 0}
    <p class="text-[13px] leading-5 text-muted-foreground" data-circle-about-bookmarks-empty="">
      {m.circle_about_bookmarks_empty()}
    </p>
  {:else}
    {#key teamId}
      <CircleBookmarks
        {teamId}
        {rows}
        {canManage}
        showTitle={false}
        showAdd={false}
        surface="about"
        actionsVisible
        class="mb-0"
      />
    {/key}
  {/if}
</AboutSection>
