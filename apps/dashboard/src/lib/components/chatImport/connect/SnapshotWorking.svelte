<script lang="ts">
  import type { SnapshotProgress } from "./snapshotLines";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import SlackWorkspaceMark from "./SlackWorkspaceMark.svelte";
  import { snapshotLines } from "./snapshotLines";

  interface Props extends SnapshotProgress {
    organizationId: string | null;
    teamName: string | null;
    teamIconUrl: string | null;
    class?: string;
  }

  const {
    organizationId,
    teamName,
    teamIconUrl,
    channelCount,
    personCount,
    proposalStatus,
    source,
    activitySwept,
    class: className,
  }: Props = $props();

  const lines = $derived(
    snapshotLines({ channelCount, personCount, proposalStatus, source, activitySwept }),
  );
</script>

<div
  class={cn("flex flex-col gap-3 rounded-xl border border-border/70 px-4 py-4 sm:px-5", className)}
  role="status"
  aria-live="polite"
>
  <span class="flex min-w-0 items-center gap-2">
    <SlackWorkspaceMark {organizationId} {teamName} {teamIconUrl} />
    <span class="truncate text-sm font-medium">
      {teamName ?? m.chat_import_snapshot_team_fallback()}
    </span>
  </span>

  <ul class="flex flex-col gap-1 text-[13px] leading-5">
    {#each lines as line (line.key)}
      <StatusLine status={line.status}>{line.text}</StatusLine>
    {/each}
  </ul>
</div>
