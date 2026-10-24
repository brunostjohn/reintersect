<script lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { AccountSharing } from "./accountSharing.svelte";
  import type { ProviderRow } from "./providerRow";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Share2 from "@lucide/svelte/icons/share-2";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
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
    sharing: AccountSharing | undefined;
    sharedReserve: ModelShareReserve | undefined;
    class?: string;
    children: Snippet<[AccountMenuControls]>;
  }

  const { row, sharing, sharedReserve, class: className, children }: Props = $props();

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

    {#if sharing && sharedReserve !== undefined}
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => sharing.openReserve(row.id, sharedReserve)}
      >
        <SlidersHorizontal class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">{m.settings_agents_pool_change_reserve()}</span>
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => sharing.stopSharing(row.id)}
      >
        <CircleMinus class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">{m.settings_agents_pool_stop_sharing()}</span>
      </DropdownContextMenu.Item>
    {:else if sharing?.workspaceName}
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => sharing.openShare(row.id)}
      >
        <Share2 class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">
          {m.settings_agents_account_share_with({ workspace: sharing.workspaceName ?? "" })}
        </span>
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
