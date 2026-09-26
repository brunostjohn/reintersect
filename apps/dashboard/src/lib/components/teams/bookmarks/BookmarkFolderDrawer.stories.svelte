<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BookmarkFolderDrawer from "./BookmarkFolderDrawer.svelte";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_FOLDER_CHILDREN,
    STORY_BOOKMARK_TEAM_ID,
  } from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Bookmark folder drawer",
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  let linksOpen = $state(true);
  let emptyOpen = $state(true);
</script>

<Story name="Open with links">
  <CircleBookmarksPlayground state="populated" admin={false}>
    <BookmarkFolderDrawer
      teamId={STORY_BOOKMARK_TEAM_ID}
      folder={STORY_BOOKMARK_FOLDER}
      rows={[STORY_BOOKMARK_FOLDER, ...STORY_BOOKMARK_FOLDER_CHILDREN]}
      open={linksOpen}
      onOpenChange={(value) => (linksOpen = value)}
    />
  </CircleBookmarksPlayground>
</Story>

<Story name="Empty folder">
  <CircleBookmarksPlayground state="populated" admin={false}>
    <BookmarkFolderDrawer
      teamId={STORY_BOOKMARK_TEAM_ID}
      folder={STORY_BOOKMARK_FOLDER}
      rows={[STORY_BOOKMARK_FOLDER]}
      open={emptyOpen}
      onOpenChange={(value) => (emptyOpen = value)}
    />
  </CircleBookmarksPlayground>
</Story>
