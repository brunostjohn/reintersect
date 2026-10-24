<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PoolRow, PoolRowAction } from "./poolRows";
  import type { AccountIdentity, AccountMeters } from "./types";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Match } from "effect";
  import AccountRowBody from "./AccountRowBody.svelte";
  import { accountUsage, formatLimitedUntil } from "./accountUsage";
  import { poolStatus } from "./poolRows";
  import { providerDisplayName } from "./providerRow";
  import { CRITICAL_PILL, STATUS_PILL, WARNING_PILL } from "./statusPill";

  interface Props {
    row: PoolRow;
    now: Date;
    meters: AccountMeters;
    actions: readonly PoolRowAction[];
    onAction: (action: PoolRowAction) => void;
    heading?: Snippet;
  }

  const { row, now, meters, actions, onAction, heading }: Props = $props();

  const usage = $derived(accountUsage(row.account, now));
  const availability = $derived(poolStatus(row, now));
  const identity = $derived(
    Match.value(row.owner).pipe(
      Match.when({ kind: "workspace" }, (): AccountIdentity => {
        const accountName = row.account.accountEmail ?? providerDisplayName(row.account.provider);

        return {
          accountName,
          kindLabel: m.settings_agents_pool_owner_workspace(),
          accessibleName: accountName,
        };
      }),
      Match.when({ kind: "shared" }, ({ sharerName, reservePercent }): AccountIdentity => {
        const accountName = m.settings_agents_pool_shared_by({ name: sharerName });

        return {
          accountName,
          kindLabel: m.settings_agents_pool_reserve_kept({ percent: reservePercent }),
          accessibleName: accountName,
        };
      }),
      Match.exhaustive,
    ),
  );
  const hasMenu = $derived(actions.length > 0);
  const onReconnect = $derived(
    availability.kind === "reconnect" && Array.contains(actions, "reconnect")
      ? () => onAction("reconnect")
      : undefined,
  );
  const padding = $derived(heading ? "pb-4" : "py-2.5");
</script>

{#snippet body()}
  <AccountRowBody {identity} {usage} {now} {meters} {hasMenu} {onReconnect} {heading}>
    {#snippet status()}
      {#if availability.kind === "reconnect"}
        <span class={cn(STATUS_PILL, WARNING_PILL)}>{m.common_status_needs_reconnection()}</span>
      {:else if availability.kind === "limited"}
        <span class={cn(STATUS_PILL, CRITICAL_PILL, "tabular-nums")}>
          {m.settings_agents_pool_status_limited({
            time: formatLimitedUntil(availability.until, now),
          })}
        </span>
      {/if}
    {/snippet}
  </AccountRowBody>
{/snippet}

{#if hasMenu}
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area class={padding}> {@render body()} </DropdownContextMenu.Area>
    <DropdownContextMenu.Content>
      {#each actions as action (action)}
        {#if action === "reconnect"}
          <DropdownContextMenu.Item
            class="group flex items-center gap-3.5"
            onSelect={() => onAction(action)}
          >
            <RotateCcw class="size-4 shrink-0 text-muted-foreground transition-colors" />
            <span class="block text-sm font-medium">{m.common_actions_reconnect()}</span>
          </DropdownContextMenu.Item>
        {:else if action === "changeReserve"}
          <DropdownContextMenu.Item
            class="group flex items-center gap-3.5"
            onSelect={() => onAction(action)}
          >
            <SlidersHorizontal class="size-4 shrink-0 text-muted-foreground transition-colors" />
            <span class="block text-sm font-medium">{m.settings_agents_pool_change_reserve()}</span>
          </DropdownContextMenu.Item>
        {:else if action === "stopSharing"}
          <DropdownContextMenu.Item
            class="group flex items-center gap-3.5"
            onSelect={() => onAction(action)}
          >
            <CircleMinus class="size-4 shrink-0 text-muted-foreground transition-colors" />
            <span class="block text-sm font-medium">{m.settings_agents_pool_stop_sharing()}</span>
          </DropdownContextMenu.Item>
        {:else}
          <DropdownContextMenu.Item
            class="group flex items-center gap-3.5"
            destructive
            onSelect={() => onAction(action)}
          >
            <Trash2 class="size-4 shrink-0 transition-colors" />
            <span class="block text-sm font-medium">{m.settings_agents_pool_remove()}</span>
          </DropdownContextMenu.Item>
        {/if}
      {/each}
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{:else}
  <div class={padding}>{@render body()}</div>
{/if}
