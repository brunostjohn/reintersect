<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import CircleBookmarksPlayground from "./CircleBookmarksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Bookmark icon",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Unicode emoji">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji="🚀" href="https://reintersect.com" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Custom emoji">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji="custom:emoji-1" href="https://reintersect.com" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Custom emoji unavailable">
  <CircleBookmarksPlayground state="empty" admin={false} customEmojiUnavailable>
    <BookmarkIcon emoji="custom:emoji-1" href="https://www.google.com" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Favicon">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} href="https://www.google.com" kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Link fallback">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} href={null} kind="link" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Folder closed">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} href={null} kind="folder" />
  </CircleBookmarksPlayground>
</Story>

<Story name="Folder open">
  <CircleBookmarksPlayground state="empty" admin={false}>
    <BookmarkIcon emoji={null} href={null} kind="folder" expanded />
  </CircleBookmarksPlayground>
</Story>
