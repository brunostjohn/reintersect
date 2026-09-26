<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import CircleBookmarksPlayground, { STORY_FAVICON } from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Bookmark icon",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Unicode emoji">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji="🚀" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Custom emoji">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji="custom:emoji-1" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Custom emoji unavailable">
  <CircleBookmarksPlayground state="empty" admin={false} customEmojiUnavailable>
    <BookmarkIcon emoji="custom:emoji-1" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Stored favicon">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} kind="link" favicon={STORY_FAVICON} />
  </CircleBookmarksPlayground>
</Story>

<Story name="Link fallback">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} kind="link" favicon={null} />
  </CircleBookmarksPlayground>
</Story>

<Story name="Folder closed">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} kind="folder" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Folder open">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} kind="folder" expanded />
  </CircleBookmarksPlayground>
</Story>
