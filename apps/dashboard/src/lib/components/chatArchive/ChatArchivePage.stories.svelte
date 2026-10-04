<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_DISCORD_THREAD } from "./archiveStoryFixtures";
  import ChatArchivePage from "./ChatArchivePage.svelte";
  import ChatArchivePageStory from "./ChatArchivePageStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Page",
    component: ChatArchivePage,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;
</script>

<Story asChild name="Slack archive">
  <ArchiveStoryProvider>
    <ChatArchivePageStory provider="slack" />
  </ArchiveStoryProvider>
</Story>

<Story asChild name="Discord archive">
  <ArchiveStoryProvider
    provider="discord"
    expandedIds={[STORY_DISCORD_THREAD.id]}
    messageById="missing"
  >
    <ChatArchivePageStory provider="discord" />
  </ArchiveStoryProvider>
</Story>

<Story asChild name="Discord archive loading">
  <ArchiveStoryProvider provider="discord" channels="loading">
    <ChatArchivePageStory provider="discord" />
  </ArchiveStoryProvider>
</Story>

<Story asChild name="Discord archive error">
  <ArchiveStoryProvider provider="discord" channels="error">
    <ChatArchivePageStory provider="discord" />
  </ArchiveStoryProvider>
</Story>

<Story asChild name="Discord archive on a phone" globals={PHONE}>
  <ArchiveStoryProvider provider="discord" messageById="missing">
    <ChatArchivePageStory provider="discord" width="w-[375px]" />
  </ArchiveStoryProvider>
</Story>
