<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import Archive from "@lucide/svelte/icons/archive";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";

  type ArchiveChannel = QueryResultType<typeof queries.slackArchive.circleChannels>[number];

  type EntryPlacement = "sidebar" | "inline";

  interface Props {
    slug: string;
    channels: ReadonlyArray<Pick<ArchiveChannel, "id" | "name" | "messagesImported">>;
    placement: EntryPlacement;
  }

  const NAMED_CHANNELS = 2;

  const { slug, channels, placement }: Props = $props();

  const messageCount = $derived(
    channels.reduce((total, channel) => total + channel.messagesImported, 0),
  );
  const messageLabel = $derived(m.slack_archive_entry_messages({ count: messageCount }));
  const channelNames = $derived(
    channels
      .slice(0, NAMED_CHANNELS)
      .map((channel) => `#${channel.name}`)
      .join(", "),
  );
  const hiddenChannelCount = $derived(Math.max(channels.length - NAMED_CHANNELS, 0));
  const channelsLabel = $derived(
    hiddenChannelCount > 0 ? `${channelNames} +${hiddenChannelCount}` : channelNames,
  );
  const href = $derived(resolve("/(app)/circles/[slug]/slack", { slug }));

  const trackOpen = () => analytics.capture("slack_archive_opened", { source: "circle_entry" });
</script>

{#if messageCount > 0 && placement === "sidebar"}
  <a
    {href}
    class="group/archive flex min-w-0 flex-col gap-0.5 rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={trackOpen}
  >
    <span class="flex min-w-0 items-center gap-2 text-sm leading-6">
      <Archive
        class="size-4 shrink-0 text-muted-foreground transition-colors group-hover/archive:text-foreground"
        aria-hidden="true"
      />
      <span class="truncate">{m.slack_archive_entry_name()}</span>
    </span>
    <span
      class="truncate text-xs leading-4 text-muted-foreground transition-colors group-hover/archive:text-foreground"
    >
      <span class="tabular-nums">{messageLabel}</span>
      <span aria-hidden="true">·</span>
      {channelsLabel}
    </span>
  </a>
{:else if messageCount > 0}
  <a
    {href}
    class="inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-sm text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={trackOpen}
  >
    <Archive class="size-3.5 shrink-0" aria-hidden="true" />
    <span class="shrink-0">{m.slack_archive_entry_title()}</span>
    <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
    <span class="shrink-0 tabular-nums">{messageLabel}</span>
    <span class="hidden shrink-0 text-muted-foreground/60 sm:inline" aria-hidden="true">·</span>
    <span class="hidden min-w-0 truncate sm:inline">{channelsLabel}</span>
    <ChevronRight class="size-3.5 shrink-0" aria-hidden="true" />
  </a>
{/if}
