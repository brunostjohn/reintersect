<script module lang="ts">
  import type { BookmarkRow } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BookmarkChipsStrip from "./BookmarkChipsStrip.svelte";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_FOLDER_CHILDREN,
    STORY_BOOKMARK_LINK,
    STORY_BOOKMARK_LINKS,
    STORY_BOOKMARK_TEAM_ID,
  } from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Bookmark chips strip",
    parameters: { layout: "fullscreen" },
  });

  const POPULATED_ROWS: ReadonlyArray<BookmarkRow> = [
    ...STORY_BOOKMARK_LINKS,
    STORY_BOOKMARK_FOLDER,
    ...STORY_BOOKMARK_FOLDER_CHILDREN,
  ];

  const OVERFLOW_ROWS: ReadonlyArray<BookmarkRow> = Array.from({ length: 12 }, (_, index) => ({
    ...STORY_BOOKMARK_LINK,
    id: `bookmark-overflow-${index}`,
    name: `Project brief ${index + 1}`,
    href: `https://example.com/brief-${index + 1}`,
    emoji: null,
    position: `a${index.toString(36)}`,
  }));

  const CUSTOM_EMOJI_ROWS: ReadonlyArray<BookmarkRow> = STORY_BOOKMARK_LINKS.filter(
    (row) => row.emoji?.startsWith("custom:") === true,
  );
</script>

{#snippet strip(rows: ReadonlyArray<BookmarkRow>, canManage: boolean)}
  <div class="max-w-[390px] rounded-lg border p-3">
    <BookmarkChipsStrip teamId={STORY_BOOKMARK_TEAM_ID} {rows} {canManage} />
  </div>
{/snippet}

<Story name="Empty">
  <CircleBookmarksPlayground state="empty" admin>
    <p class="mb-3 text-sm text-muted-foreground">
      A circle without bookmarks renders no chips strip.
    </p>
    {@render strip([], true)}
  </CircleBookmarksPlayground>
</Story>

<Story name="Member">
  <CircleBookmarksPlayground state="populated" admin={false}>
    {@render strip(POPULATED_ROWS, false)}
  </CircleBookmarksPlayground>
</Story>

<Story name="Admin">
  <CircleBookmarksPlayground state="populated" admin>
    {@render strip(POPULATED_ROWS, true)}
  </CircleBookmarksPlayground>
</Story>

<Story name="Overflow">
  <CircleBookmarksPlayground state="populated" admin>
    {@render strip(OVERFLOW_ROWS, true)}
  </CircleBookmarksPlayground>
</Story>

<Story name="Custom emoji chip">
  <CircleBookmarksPlayground state="populated" admin={false}>
    {@render strip(CUSTOM_EMOJI_ROWS, false)}
  </CircleBookmarksPlayground>
</Story>
