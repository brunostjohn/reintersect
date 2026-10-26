<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import {
    openAddBookmarkDialog,
    openEditBookmarkDialog,
    openNewFolderDialog,
  } from "./bookmarkDialogState.svelte";
  import CircleBookmarkDialog from "./CircleBookmarkDialog.svelte";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_LINK,
    STORY_BOOKMARK_TEAM_ID,
  } from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Circle bookmark dialog",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const openAdd = () => openAddBookmarkDialog({ teamId: STORY_BOOKMARK_TEAM_ID, parentId: null });

  const openNewFolder = () => openNewFolderDialog({ teamId: STORY_BOOKMARK_TEAM_ID });

  const openFolderForBookmark = () =>
    openNewFolderDialog({ teamId: STORY_BOOKMARK_TEAM_ID, bookmarkId: STORY_BOOKMARK_LINK.id });

  const openEditLink = () =>
    openEditBookmarkDialog({ teamId: STORY_BOOKMARK_TEAM_ID, bookmark: STORY_BOOKMARK_LINK });

  const openEditFolder = () =>
    openEditBookmarkDialog({ teamId: STORY_BOOKMARK_TEAM_ID, bookmark: STORY_BOOKMARK_FOLDER });

  const revealNewFolder = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("combobox", { name: "Folder" }));
    await userEvent.click(await body.findByRole("option", { name: "New folder…" }));
  };
</script>

<Story name="Add link">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openAdd}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="Edit link">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openEditLink}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="New folder">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openNewFolder}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="Edit folder">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openEditFolder}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="Add link on a phone" globals={phoneViewport}>
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openAdd}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="Add link with new folder revealed" play={revealNewFolder}>
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openAdd}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>

<Story name="New folder for existing bookmark">
  <CircleBookmarksPlayground state="populated" admin withFolders setup={openFolderForBookmark}>
    <CircleBookmarkDialog />
  </CircleBookmarksPlayground>
</Story>
