<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { Breadcrumb } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import ArchiveFeed from "$lib/components/slackArchive/ArchiveFeed.svelte";
  import ArchiveToolbar from "$lib/components/slackArchive/ArchiveToolbar.svelte";
  import {
    showsArchiveChannelLabel,
    sortArchiveChannelIds,
  } from "$lib/components/slackArchive/archiveGrouping";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  const ARCHIVE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
  const circle = $derived(
    circleQuery.current?.slug === data.slug ? circleQuery.current : undefined,
  );

  const channelsQuery = useZeroQuery(() =>
    queries.slackArchive.circleChannels({ circleSlug: data.slug }),
  );
  const channels = $derived(channelsQuery.current ?? []);
  const windowEnd = $derived.by(() => {
    const newest = Array.reduce(channels, 0, (latest, channel) =>
      Math.max(latest, channel.newestMessageAt ?? 0),
    );

    return newest > 0 ? newest : Date.now();
  });

  let selectedChannelIds = $state<string[]>([]);
  let headerHeight = $state(0);
  const slackChannelIds = $derived(
    selectedChannelIds.length > 0 ? sortArchiveChannelIds(selectedChannelIds) : undefined,
  );
  const showChannel = $derived(
    showsArchiveChannelLabel({
      channelCount: channels.length,
      selectedCount: selectedChannelIds.length,
    }),
  );

  $effect(() => {
    if (!channelsQuery.notFound) return;

    void goto(resolve(`/circles/${data.slug}`), { replaceState: true });
  });

  useTitle((titleStore) => {
    if (circle?.emoji && circle.name) {
      titleStore.title = m.slack_archive_page_title({ circle: `${circle.emoji}${circle.name}` });
    }
  });
</script>

<div class="flex min-h-full flex-col">
  <header
    data-desktop-titlebar-controls
    class="sticky top-0 z-30 border-b border-border/70 bg-background"
    bind:clientHeight={headerHeight}
  >
    <div class="mx-auto w-full max-w-3xl px-4 py-2.5 sm:px-6">
      {#snippet breadcrumb()}
        <Breadcrumb.Root class="overflow-hidden">
          <Breadcrumb.List class="flex-nowrap overflow-hidden text-[13px]">
            <Breadcrumb.Item class="min-w-0">
              <Breadcrumb.Link href={`/circles/${data.slug}`} class="truncate">
                {circle ? `${circle.emoji} ${circle.name}` : data.slug}
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator class="shrink-0" />
            <Breadcrumb.Item class="shrink-0">
              <Breadcrumb.Page>{m.slack_archive_page_breadcrumb()}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.List>
        </Breadcrumb.Root>
      {/snippet}

      {#if channels.length > 0}
        <ArchiveToolbar
          circleSlug={data.slug}
          {channels}
          bind:selectedChannelIds
          {slackChannelIds}
          windowStart={windowEnd - ARCHIVE_WINDOW_MS}
          {windowEnd}
        >
          {@render breadcrumb()}
        </ArchiveToolbar>
      {:else}
        <div class="flex h-8 items-center">
          {@render breadcrumb()}
        </div>
      {/if}
    </div>
  </header>

  <div class="isolate mx-auto w-full max-w-3xl flex-1">
    {#if channelsQuery.error}
      <p class="p-8 text-center text-[13px] text-muted-foreground">
        {m.slack_archive_page_error()}
      </p>
    {:else if channels.length > 0}
      {#key data.slug}
        <ArchiveFeed
          circleSlug={data.slug}
          {slackChannelIds}
          {showChannel}
          getScrollElement={() => appShell.mainContent}
          viewportInsetTop={headerHeight}
        />
      {/key}
    {/if}
  </div>
</div>
