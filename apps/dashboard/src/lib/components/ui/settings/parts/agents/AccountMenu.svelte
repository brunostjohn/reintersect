<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ProviderRow } from "./providerRow";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { ConnectProviderDialog } from "./connect";
  import DisconnectDialog from "./DisconnectDialog.svelte";

  interface AccountMenuControls {
    openReconnect: () => void;
  }

  interface Props {
    row: ProviderRow;
    class?: string;
    children: Snippet<[AccountMenuControls]>;
  }

  const { row, class: className, children }: Props = $props();

  let disconnectDialogOpen = $state(false);
  let reconnectDialogOpen = $state(false);

  const controls = { openReconnect: () => (reconnectDialogOpen = true) };
</script>

<DisconnectDialog bind:open={disconnectDialogOpen} id={row.id} provider={row.provider} />

<ConnectProviderDialog provider={row.provider} intent="reconnect" bind:open={reconnectDialogOpen} />

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area class={className}>
    {@render children(controls)}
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
