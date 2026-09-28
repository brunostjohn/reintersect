<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveFeed from "./ArchiveFeed.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG } from "./archiveStoryFixtures";

  interface StoryArgs {
    feed: "loading" | "error" | "empty" | "populated";
  }

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Feed",
    component: ArchiveFeed,
    render: template,
    args: { feed: "populated" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider feed={args.feed}>
    <div data-archive-story-scroller class="h-[32rem] w-[40rem] max-w-full overflow-y-auto">
      <ArchiveFeed
        circleSlug={STORY_CIRCLE_SLUG}
        slackChannelIds={undefined}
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
