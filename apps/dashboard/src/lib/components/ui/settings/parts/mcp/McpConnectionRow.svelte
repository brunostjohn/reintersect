<script lang="ts">
  import type { McpConnectionRow } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useTimestamp } from "@reintersect/ui";
  import { connectionSubtitle } from "./connectionRows";
  import McpClientIcon from "./McpClientIcon.svelte";

  interface Props {
    row: McpConnectionRow;
    onDisconnect: (row: McpConnectionRow) => void;
  }

  const { row, onDisconnect }: Props = $props();

  const connectedTimestamp = useTimestamp(() => ({ time: row.connectedAt }));
  const lastUsedTimestamp = useTimestamp(() => ({ time: row.lastUsedAt ?? row.connectedAt }));

  const subtitle = $derived(
    connectionSubtitle({
      connectedLabel: connectedTimestamp.time,
      lastUsedLabel: row.lastUsedAt === null ? null : lastUsedTimestamp.time,
    }),
  );
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <div class="flex items-center gap-3.5 px-4 py-4 sm:px-5">
      <McpClientIcon client={row.client} logo={row.logo} />
      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-baseline gap-2">
          <span class="truncate text-sm font-medium">{row.name}</span>
          {#if row.version}
            <span class="shrink-0 text-[13px] text-muted-foreground">{row.version}</span>
          {/if}
          {#if row.needsReconnect}
            <span
              class="shrink-0 self-center rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
            >
              {m.common_status_needs_reconnection()}
            </span>
          {/if}
        </span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">{subtitle}</span>
      </span>

      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            type="button"
            class="rounded-full p-1 transition-colors hover:bg-muted-foreground/10"
            aria-label={m.common_a11y_actions_for({ name: row.name })}
            {...props}
          >
            <Ellipsis class="size-4 shrink-0 text-muted-foreground" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item
      class="group flex items-center gap-3.5"
      onSelect={() => onDisconnect(row)}
    >
      <Unplug class="size-4 shrink-0 text-muted-foreground transition-colors" />
      <span class="block text-sm font-medium">{m.common_actions_disconnect()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
