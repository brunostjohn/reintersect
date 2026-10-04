<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import {
    STORY_CIRCLE_SLUG,
    STORY_DISCORD_FEED,
    STORY_DISCORD_THREAD,
    STORY_FEED,
    STORY_THREAD_PARENT,
  } from "./archiveStoryFixtures";

  interface StoryArgs {
    provider: ChatImportProvider;
    feedIndexes: ReadonlyArray<number>;
    showChannel: boolean;
    thread: "loading" | "error" | "empty" | "populated";
    expanded: boolean;
    messageById: "found" | "missing" | "loading";
  }

  const FEEDS = { slack: STORY_FEED, discord: STORY_DISCORD_FEED };
  const THREADS = { slack: STORY_THREAD_PARENT, discord: STORY_DISCORD_THREAD };

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Message row",
    component: ArchiveMessageRow,
    render: template,
    args: {
      provider: "slack",
      feedIndexes: [0, 1],
      showChannel: false,
      thread: "populated",
      expanded: false,
      messageById: "found",
    },
  });
</script>

{#snippet template(args: StoryArgs)}
  {@const feed = FEEDS[args.provider]}
  <ArchiveStoryProvider
    provider={args.provider}
    thread={args.thread}
    expandedIds={args.expanded ? [THREADS[args.provider].id] : []}
    messageById={args.messageById}
  >
    <div class="w-[40rem] max-w-full">
      {#each args.feedIndexes as feedIndex, position (feedIndex)}
        {@const message = feed[feedIndex]}
        {#if message}
          <ArchiveMessageRow
            {message}
            previous={position === 0 ? undefined : feed[args.feedIndexes[position - 1] ?? -1]}
            circleSlug={STORY_CIRCLE_SLUG}
            provider={args.provider}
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

<Story name="Discord custom emoji reactions" args={{ provider: "discord", feedIndexes: [0] }} />

<Story name="Discord inline reply" args={{ provider: "discord", feedIndexes: [0, 1] }} />

<Story
  name="Discord inline reply to a message outside the archive"
  args={{ provider: "discord", feedIndexes: [5], messageById: "missing" }}
/>

<Story
  name="Discord inline reply still loading"
  args={{ provider: "discord", feedIndexes: [5], messageById: "loading" }}
/>

<Story
  name="Discord forum post opened as a conversation"
  args={{ provider: "discord", feedIndexes: [2], showChannel: true }}
/>

<Story
  name="Discord forum post"
  args={{ provider: "discord", feedIndexes: [3], showChannel: true }}
/>

<Story
  name="Discord thread expanded"
  args={{ provider: "discord", feedIndexes: [4], expanded: true }}
/>
