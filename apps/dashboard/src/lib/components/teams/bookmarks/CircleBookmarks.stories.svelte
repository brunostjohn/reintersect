<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CircleBookmarks from "./CircleBookmarks.svelte";
  import CircleBookmarksPlayground, {
    STORY_BOOKMARK_TEAM_ID,
  } from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Circle bookmarks",
    parameters: { layout: "fullscreen" },
  });

  const expandTeamDocs = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Team docs, 2 bookmarks" }));
  };
</script>

<Story name="Empty">
  <CircleBookmarksPlayground state="empty" admin>
    <p class="text-sm text-muted-foreground">
      A circle without bookmarks shows no bookmarks section.
    </p>
    <CircleBookmarks teamId={STORY_BOOKMARK_TEAM_ID} rows={[]} canManage />
  </CircleBookmarksPlayground>
</Story>

<Story name="Member populated">
  <CircleBookmarksPlayground state="populated" admin={false} withFolders />
</Story>

<Story name="Admin populated">
  <CircleBookmarksPlayground state="populated" admin withFolders />
</Story>

<Story name="Admin folder expanded" play={expandTeamDocs}>
  <CircleBookmarksPlayground state="populated" admin withFolders />
</Story>

<Story name="Custom emoji unavailable">
  <CircleBookmarksPlayground state="populated" admin={false} customEmojiUnavailable />
</Story>
