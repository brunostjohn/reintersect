<script lang="ts">
  import type { ProviderRow } from "./providerRow";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, useTimestamp } from "@reintersect/ui";
  import DisconnectDialog from "$lib/components/ui/settings/parts/agents/DisconnectDialog.svelte";
  import { ConnectProviderDialog } from "./connect";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    row: ProviderRow;
  }

  const { row }: Props = $props();

  let disconnectDialogOpen = $state(false);
  let reconnectDialogOpen = $state(false);

  const mountedAt = new Date();

  const connectedTimestamp = useTimestamp(() => ({ time: row.connectedAt ?? mountedAt }));

  const connectedLabel = $derived(
    row.connectedAt
      ? m.common_status_connected_at({ time: connectedTimestamp.time })
      : m.common_status_connected(),
  );
</script>

<DisconnectDialog bind:open={disconnectDialogOpen} id={row.id} provider={row.provider} />

<ConnectProviderDialog provider={row.provider} bind:open={reconnectDialogOpen} />

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <div class="group flex items-center gap-3.5 px-4 py-4 transition-colors sm:px-5">
      <ProviderIcon provider={row.provider} />
      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-center gap-2">
          <ProviderDisplayName provider={row.provider} class="truncate" />
          {#if row.needsReconnect}
            <span
              class="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
            >
              {m.common_status_needs_reconnection()}
            </span>
          {/if}
        </span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">
          {#if row.accountEmail}
            <span class="sm:hidden">{row.accountEmail} · {connectedLabel}</span>
            <span class="hidden sm:inline">{connectedLabel}</span>
          {:else}
            {connectedLabel}
          {/if}
        </span>
      </span>

      {#if row.accountEmail}
        <span class="hidden max-w-[14rem] truncate text-[13px] text-muted-foreground sm:block">
          {row.accountEmail}
        </span>
      {/if}

      {#if row.needsReconnect}
        <Button
          variant="outline"
          size="sm"
          class="shrink-0 px-2.5 sm:px-3"
          aria-label={m.settings_agents_provider_reconnect_label({
            provider: providerDisplayName(row.provider),
          })}
          onclick={() => (reconnectDialogOpen = true)}
        >
          <RotateCcw class="size-3.5" />
          <span class="hidden sm:inline">{m.common_actions_reconnect()}</span>
        </Button>
      {/if}

      <DropdownContextMenu.Button>
        {#snippet child({props})}
          <button
            type="button"
            class="p-1 rounded-full hover:bg-muted-foreground/10 transition-colors"
            aria-label={m.settings_agents_provider_actions_label()}
            {...props}
          >
            <Ellipsis class="size-4 shrink-0 text-muted-foreground transition-colors" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    {#if row.needsReconnect}
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => (reconnectDialogOpen = true)}
      >
        <RotateCcw class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">{m.common_actions_reconnect()}</span>
      </DropdownContextMenu.Item>
    {/if}

    <DropdownContextMenu.Item
      class="group flex items-center gap-3.5"
      onSelect={() => (disconnectDialogOpen = true)}
    >
      <Unplug class="size-4 shrink-0 text-muted-foreground transition-colors" />
      <span class="block text-sm font-medium">{m.common_actions_disconnect()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
