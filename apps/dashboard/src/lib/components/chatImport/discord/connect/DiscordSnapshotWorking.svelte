<script lang="ts">
  import type {
    DiscordServerMark,
    DiscordSnapshotProgress,
  } from "$lib/components/chatImport/discord/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, syncShimmerPhase } from "@reintersect/ui";
  import SlackWorkspaceMark from "$lib/components/chatImport/connect/SlackWorkspaceMark.svelte";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import { discordSnapshotLines } from "./discordSnapshotLines";

  interface Props extends DiscordSnapshotProgress {
    server: DiscordServerMark;
    class?: string;
  }

  const {
    server,
    channelCount,
    forumCount,
    personCount,
    proposalStatus,
    class: className,
  }: Props = $props();

  const lines = $derived(
    discordSnapshotLines({ channelCount, forumCount, personCount, proposalStatus }),
  );
  const reading = $derived(proposalStatus !== "completed");
  const heading = $derived.by(() => {
    if (reading) {
      return server.name
        ? m.chat_import_discord_connect_snapshot_reading({ server: server.name })
        : m.chat_import_discord_connect_snapshot_reading_fallback();
    }

    return server.name
      ? m.chat_import_discord_connect_snapshot_read({ server: server.name })
      : m.chat_import_discord_connect_snapshot_read_fallback();
  });
</script>

<div
  class={cn("flex flex-col gap-3 rounded-xl border border-border/70 px-4 py-4 sm:px-5", className)}
  role="status"
  aria-live="polite"
>
  <span class="flex min-w-0 items-center gap-2">
    <SlackWorkspaceMark
      organizationId={server.organizationId}
      teamName={server.name}
      teamIconUrl={server.iconUrl}
    />
    <span class={["truncate text-sm font-medium", reading && "shimmer"]} {@attach syncShimmerPhase}>
      {heading}
    </span>
  </span>

  <ul class="flex flex-col gap-1 text-[13px] leading-5">
    {#each lines as line (line.key)}
      <StatusLine status={line.status}>{line.text}</StatusLine>
    {/each}
  </ul>
</div>
