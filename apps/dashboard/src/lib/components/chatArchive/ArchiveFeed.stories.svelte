<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveFeed from "./ArchiveFeed.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG, STORY_DISCORD_THREAD } from "./archiveStoryFixtures";

  interface StoryArgs {
    feed: "loading" | "error" | "empty" | "populated";
    provider: ChatImportProvider;
    width: string;
  }

  const DISCORD_EXPANDED = [STORY_DISCORD_THREAD.id];

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Feed",
    component: ArchiveFeed,
    render: template,
    args: { feed: "populated", provider: "slack", width: "w-[40rem]" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider
    feed={args.feed}
    provider={args.provider}
    expandedIds={args.provider === "discord" ? DISCORD_EXPANDED : []}
    messageById={args.provider === "discord" ? "missing" : "found"}
  >
    <div data-archive-story-scroller class={`h-[32rem] ${args.width} max-w-full overflow-y-auto`}>
      <ArchiveFeed
        circleSlug={STORY_CIRCLE_SLUG}
        provider={args.provider}
        sourceChannelIds={undefined}
        showChannel={true}
        getScrollElement={() =>
          document.querySelector<HTMLElement>("[data-archive-story-scroller]")}
      />
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Populated" />

<Story name="Loading" args={{ feed: "loading" }} />

<Story name="Error" args={{ feed: "error" }} />

<Story name="Empty" args={{ feed: "empty" }} />

<Story name="Discord populated" args={{ provider: "discord" }} />

<Story name="Discord empty" args={{ provider: "discord", feed: "empty" }} />

<Story name="Discord error" args={{ provider: "discord", feed: "error" }} />

<Story name="Discord on a phone" args={{ provider: "discord", width: "w-[375px]" }} />
