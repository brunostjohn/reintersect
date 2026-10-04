<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";

  interface ArchivePageCopy {
    readonly title: (circle: string) => string;
    readonly breadcrumb: string;
    readonly error: string;
  }

  const ARCHIVE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

  const PAGE_COPY: Record<ChatImportProvider, ArchivePageCopy> = {
    slack: {
      title: (circle) => m.chat_archive_page_title({ circle }),
      breadcrumb: m.chat_archive_page_breadcrumb(),
      error: m.chat_archive_page_error(),
    },
    discord: {
      title: (circle) => m.chat_archive_discord_page_title({ circle }),
      breadcrumb: m.chat_archive_discord_page_breadcrumb(),
      error: m.chat_archive_discord_page_error(),
    },
  };
</script>

<script lang="ts">
  import { Breadcrumb, Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import ArchiveFeed from "./ArchiveFeed.svelte";
  import ArchiveToolbar from "./ArchiveToolbar.svelte";
  import { showsArchiveChannelLabel, sortArchiveChannelIds } from "./archiveGrouping";

  interface Props {
    slug: string;
    provider: ChatImportProvider;
  }

  const { slug, provider }: Props = $props();

  const appShell = useAppShellContext();

  const copy = $derived(PAGE_COPY[provider]);

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circle = $derived(circleQuery.current?.slug === slug ? circleQuery.current : undefined);

  const channelsQuery = useZeroQuery(() =>
    queries.chatArchive.circleChannels({ circleSlug: slug, provider }),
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
  const sourceChannelIds = $derived(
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

    void goto(resolve(`/circles/${slug}`), { replaceState: true });
  });

  useTitle((titleStore) => {
    if (circle?.emoji && circle.name) {
      titleStore.title = copy.title(`${circle.emoji}${circle.name}`);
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
              <Breadcrumb.Link href={resolve(`/circles/${slug}`)} class="truncate">
                {circle ? `${circle.emoji} ${circle.name}` : slug}
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator class="shrink-0" />
            <Breadcrumb.Item class="shrink-0">
              <Breadcrumb.Page>{copy.breadcrumb}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.List>
        </Breadcrumb.Root>
      {/snippet}

      {#if channels.length > 0}
        <ArchiveToolbar
          circleSlug={slug}
          {provider}
          {channels}
          bind:selectedChannelIds
          {sourceChannelIds}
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
      <div class="flex flex-col items-center gap-3 p-8 text-center">
        <p class="text-pretty text-[13px] text-muted-foreground" role="alert">{copy.error}</p>
        <Button type="button" size="sm" variant="outline" onclick={() => channelsQuery.refetch()}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if channels.length > 0}
      {#key slug}
        <ArchiveFeed
          circleSlug={slug}
          {provider}
          {sourceChannelIds}
          {showChannel}
          getScrollElement={() => appShell.mainContent}
          viewportInsetTop={headerHeight}
        />
      {/key}
    {/if}
  </div>
</div>
