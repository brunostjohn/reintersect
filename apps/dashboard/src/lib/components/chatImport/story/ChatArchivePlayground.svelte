<script lang="ts">
  import type { StoryCircle } from "$lib/story/fakeBackend";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import ArchiveFeed from "$lib/components/chatArchive/ArchiveFeed.svelte";
  import ArchiveToolbar from "$lib/components/chatArchive/ArchiveToolbar.svelte";
  import {
    showsArchiveChannelLabel,
    sortArchiveChannelIds,
  } from "$lib/components/chatArchive/archiveGrouping";
  import ChatArchiveHeaderEntry from "$lib/components/chatArchive/ChatArchiveHeaderEntry.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    circle: StoryCircle;
  }

  const { circle }: Props = $props();

  const ARCHIVE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

  const channelsQuery = useZeroQuery(() =>
    queries.chatArchive.circleChannels({ circleSlug: circle.slug, provider: "slack" }),
  );

  let selectedChannelIds = $state<string[]>([]);
  let scroller = $state<HTMLElement | null>(null);
  let headerHeight = $state(0);

  const channels = $derived(channelsQuery.current ?? []);
  const windowEnd = $derived(
    Array.reduce(channels, 0, (latest, channel) =>
      Math.max(latest, channel.newestMessageAt ?? 0),
    ) || Date.now(),
  );
  const sourceChannelIds = $derived(
    selectedChannelIds.length > 0 ? sortArchiveChannelIds(selectedChannelIds) : undefined,
  );
  const showChannel = $derived(
    showsArchiveChannelLabel({
      channelCount: channels.length,
      selectedCount: selectedChannelIds.length,
    }),
  );
</script>

<div bind:this={scroller} class="h-svh overflow-y-auto overscroll-contain">
  <header
    class="sticky top-0 z-10 border-b border-border/70 bg-background"
    bind:clientHeight={headerHeight}
  >
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-3 sm:px-6">
      <p class="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true">{circle.emoji}</span>
        {circle.name}
        <span class="font-normal text-muted-foreground">/ {m.chat_archive_page_breadcrumb()}</span>
      </p>
      <ChatArchiveHeaderEntry slug={circle.slug} />
      {#if channels.length > 0}
        <ArchiveToolbar
          circleSlug={circle.slug}
          provider="slack"
          {channels}
          bind:selectedChannelIds
          {sourceChannelIds}
          windowStart={windowEnd - ARCHIVE_WINDOW_MS}
          {windowEnd}
        />
      {/if}
    </div>
  </header>

  <div class="mx-auto w-full max-w-3xl">
    {#if channels.length > 0}
      {#key circle.slug}
        <ArchiveFeed
          circleSlug={circle.slug}
          provider="slack"
          {sourceChannelIds}
          {showChannel}
          getScrollElement={() => scroller}
          viewportInsetTop={headerHeight}
        />
      {/key}
    {:else}
      <!-- i18n-ignore: storybook playground -->
      <p class="p-8 text-center text-[13px] text-muted-foreground">
        This circle has no Slack history yet. Finish the import first.
      </p>
    {/if}
  </div>
</div>
