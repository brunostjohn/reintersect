<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { openDeleteFolderDialog } from "./bookmarkDialogState.svelte";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_TEAM_ID,
  } from "./CircleBookmarksPlayground.svelte";
  import DeleteBookmarkFolderDialog from "./DeleteBookmarkFolderDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Delete bookmark folder dialog",
    parameters: { layout: "fullscreen" },
  });

  const openFolder = (count: number) => () =>
    openDeleteFolderDialog({
      teamId: STORY_BOOKMARK_TEAM_ID,
      id: STORY_BOOKMARK_FOLDER.id,
      name: STORY_BOOKMARK_FOLDER.name,
      count,
    });
</script>

<Story name="Folder with bookmarks">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openFolder(3)}>
    <DeleteBookmarkFolderDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="Empty folder">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openFolder(0)}>
    <DeleteBookmarkFolderDialog />
  </CircleBookmarksPlayground>
</Story>
