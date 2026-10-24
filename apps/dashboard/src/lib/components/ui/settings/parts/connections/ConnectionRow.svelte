<script lang="ts">
  import type { Connection } from "@reintersect/backend/schema";
  import type { ProactiveReadState } from "./proactiveReads";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Settings2 from "@lucide/svelte/icons/settings-2";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import {
    connectionStatusDisplay,
    formatConnectionDate,
    isPendingStatus,
    isWorkspaceIntegrationConnection,
    needsReconnect,
    ToolkitPresentationIcon,
  } from "$lib/components/connections";
  import { RECONNECT_PILL_CLASS } from "./connectionRowStyles";
  import ProactiveReadSwitch from "./ProactiveReadSwitch.svelte";

  interface Props {
    connection: Connection;
    reconnecting?: boolean;
    proactiveRead?: ProactiveReadState;
    onRequestRemove: (connection: Connection) => void;
    onRequestReconnect: (connection: Connection) => void;
    onRequestManage: () => void;
  }

  const {
    connection,
    reconnecting = false,
    proactiveRead,
    onRequestRemove,
    onRequestReconnect,
    onRequestManage,
  }: Props = $props();

  const management = $derived(
    isWorkspaceIntegrationConnection(connection) ? "workspaceSettings" : "full",
  );

  const isStale = $derived(needsReconnect(connection.status));

  const summary = $derived.by(() => {
    if (reconnecting) return m.common_status_reconnecting();

    if (isPendingStatus(connection.status) || connection.status === "INACTIVE") {
      return connectionStatusDisplay(connection.status).label;
    }

    const connectedOn = formatConnectionDate(connection.createdAt);

    return connectedOn === null
      ? m.common_status_connected()
      : m.settings_agents_connectors_connected_since({ date: connectedOn });
  });
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area class="block px-4 py-4 sm:px-5">
    <div class="group @container flex items-center gap-3.5">
      <ToolkitPresentationIcon slug={connection.toolkitSlug} name={connection.toolkitName} />

      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-center gap-2">
          <span class="truncate text-sm font-medium">{connection.toolkitName}</span>
          {#if isStale && management === "full"}
            <button
              type="button"
              class={RECONNECT_PILL_CLASS}
              aria-label={m.settings_agents_connectors_reconnect_label({
                toolkit: connection.toolkitName,
              })}
              disabled={reconnecting}
              onclick={() => onRequestReconnect(connection)}
            >
              {#if reconnecting}
                <LoaderCircle class="size-3 animate-spin" />
                {m.common_status_reconnecting()}
              {:else}
                {m.common_status_needs_reconnection()}
              {/if}
            </button>
          {/if}
        </span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">{summary}</span>
        {#if connection.statusReason}
          <span class="mt-0.5 block truncate text-[13px] text-muted-foreground">
            {connection.statusReason}
          </span>
        {/if}
      </span>

      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            type="button"
            class="rounded-full p-1 transition-colors hover:bg-muted-foreground/10"
            aria-label={m.settings_agents_connectors_actions_label({ toolkit: connection.toolkitName })}
            {...props}
          >
            <Ellipsis class="size-4 shrink-0 text-muted-foreground transition-colors" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
    {#if proactiveRead}
      <div class="mt-3 pl-[2.375rem]">
        <ProactiveReadSwitch read={proactiveRead} />
      </div>
    {/if}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    {#if management === "workspaceSettings"}
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => onRequestManage()}
      >
        <Settings2 class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium"
          >{m.settings_agents_connectors_manage_in_integrations()}</span
        >
      </DropdownContextMenu.Item>
    {:else}
      {#if isStale}
        <DropdownContextMenu.Item
          class="group flex items-center gap-3.5"
          disabled={reconnecting}
          onSelect={() => onRequestReconnect(connection)}
        >
          {#if reconnecting}
            <LoaderCircle class="size-4 shrink-0 animate-spin text-muted-foreground" />
            <span class="block text-sm font-medium">{m.common_status_reconnecting()}</span>
          {:else}
            <RotateCcw class="size-4 shrink-0 text-muted-foreground transition-colors" />
            <span class="block text-sm font-medium">{m.common_actions_reconnect()}</span>
          {/if}
        </DropdownContextMenu.Item>
      {/if}

      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => onRequestRemove(connection)}
      >
        <Trash2 class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">{m.common_actions_remove()}</span>
      </DropdownContextMenu.Item>
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
