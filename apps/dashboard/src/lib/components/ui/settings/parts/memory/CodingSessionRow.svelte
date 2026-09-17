<script lang="ts">
  import type { CodingSessionRowData } from "./codingSessions";
  import { useTimestamp } from "@reintersect/ui";
  import McpClientIcon from "$lib/components/ui/settings/parts/mcp/McpClientIcon.svelte";
  import { HOST_CLIENTS, HOST_LABELS } from "./codingSessions";

  interface Props {
    session: CodingSessionRowData;
  }

  const { session }: Props = $props();

  const lastActive = $derived(new Date(session.lastEventAt));
  const lastActiveTimestamp = useTimestamp(() => ({ time: lastActive }));
</script>

<li class="flex items-center gap-3 py-3">
  <McpClientIcon client={HOST_CLIENTS[session.host]} />

  <div class="min-w-0 flex-1">
    {#if session.repositoryFullName}
      <p class="truncate text-sm font-medium">{session.repositoryFullName}</p>
    {:else}
      <p class="text-muted-foreground truncate text-sm">No repository</p>
    {/if}
    <p class="text-muted-foreground truncate text-[13px]">
      {HOST_LABELS[session.host]}
      {#if session.branch}
        <span aria-hidden="true"> · </span><span class="font-mono text-xs">{session.branch}</span>
      {/if}
    </p>
  </div>

  <time
    class="text-muted-foreground shrink-0 text-xs"
    datetime={lastActive.toISOString()}
    title={lastActive.toLocaleString()}
    >{lastActiveTimestamp.time}</time
  >
</li>
