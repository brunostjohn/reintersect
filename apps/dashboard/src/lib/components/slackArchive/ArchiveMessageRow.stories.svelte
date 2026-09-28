<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG, STORY_FEED, STORY_THREAD_PARENT } from "./archiveStoryFixtures";

  interface StoryArgs {
    feedIndexes: ReadonlyArray<number>;
    showChannel: boolean;
    thread: "loading" | "error" | "empty" | "populated";
    expanded: boolean;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Message row",
    component: ArchiveMessageRow,
    render: template,
    args: { feedIndexes: [0, 1], showChannel: false, thread: "populated", expanded: false },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider
    thread={args.thread}
    expandedIds={args.expanded ? [STORY_THREAD_PARENT.id] : []}
  >
    <div class="w-[40rem] max-w-full">
      {#each args.feedIndexes as feedIndex, position (feedIndex)}
        {@const message = STORY_FEED[feedIndex]}
        {#if message}
          <ArchiveMessageRow
            {message}
            previous={position === 0 ? undefined : STORY_FEED[args.feedIndexes[position - 1] ?? -1]}
            circleSlug={STORY_CIRCLE_SLUG}
            showChannel={args.showChannel}
          />
        {/if}
      {/each}
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Grouped" />

<Story name="Day separator" args={{ feedIndexes: [1, 2] }} />

<Story name="Several channels" args={{ feedIndexes: [1, 2, 3], showChannel: true }} />

<Story name="Thread collapsed" args={{ feedIndexes: [2] }} />

<Story name="Thread expanded" args={{ feedIndexes: [2], expanded: true }} />

<Story name="Promoted to a conversation" args={{ feedIndexes: [3] }} />

<Story name="Files" args={{ feedIndexes: [4] }} />
