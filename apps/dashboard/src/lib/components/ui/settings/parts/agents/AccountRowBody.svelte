<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AccountUsage } from "./accountUsage";
  import type { AccountIdentity, AccountMeters } from "./types";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, useTimestamp } from "@reintersect/ui";
  import AccountMenuButton from "./AccountMenuButton.svelte";
  import AccountUsageLine from "./AccountUsageLine.svelte";
  import { meterKey } from "./accountUsage";
  import UsageMeter from "./UsageMeter.svelte";

  interface Props {
    identity: AccountIdentity;
    usage: AccountUsage;
    now: Date;
    meters: AccountMeters;
    hasMenu: boolean;
    onReconnect: (() => void) | undefined;
    heading?: Snippet;
    status: Snippet;
  }

  const { identity, usage, now, meters, hasMenu, onReconnect, heading, status }: Props = $props();

  const updatedTimestamp = useTimestamp(() => ({ time: usage.staleSince ?? now }));
  const updated = $derived(
    usage.staleSince === null ? null : m.common_status_updated_at({ time: updatedTimestamp.time }),
  );
</script>

{#snippet details(nameClass: string)}
  <span class={cn("min-w-0 max-w-full [overflow-wrap:anywhere]", nameClass)}
    >{identity.accountName}</span
  >
  {#if identity.kindLabel}
    <span class="min-w-0 max-w-full text-[13px] text-muted-foreground [overflow-wrap:anywhere]"
      >{identity.kindLabel}</span
    >
  {/if}
  {#if usage.planLabel}
    <span
      class="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted-foreground ring-1 ring-inset ring-border"
      >{usage.planLabel}</span
    >
  {/if}
  {@render status()}
{/snippet}

{#snippet actions()}
  <span class="flex h-7 shrink-0 items-center gap-1.5">
    {#if onReconnect}
      <Button
        variant="outline"
        size="sm"
        class="-my-0.5 h-8 shrink-0 px-2 @sm:px-2.5"
        aria-label={m.settings_agents_account_reconnect_label({
          account: identity.accessibleName,
        })}
        onclick={onReconnect}
      >
        <RotateCcw class="size-3.5" />
        <span class="hidden @sm:inline">{m.common_actions_reconnect()}</span>
      </Button>
    {/if}
    {#if hasMenu}
      <AccountMenuButton accessibleName={identity.accessibleName} />
    {/if}
  </span>
{/snippet}

{#snippet usageLines()}
  {#if !usage.hasUsage}
    <p class="text-xs text-muted-foreground">{m.settings_agents_usage_none_yet()}</p>
  {:else if meters === "text"}
    <AccountUsageLine
      meters={usage.meters}
      {now}
      {updated}
      accessibleName={identity.accessibleName}
    />
  {:else}
    {#if usage.meters.length > 0}
      <div class="grid gap-3 @sm:grid-cols-2 @sm:gap-x-6">
        {#each usage.meters as meter (meterKey(meter))}
          <UsageMeter {meter} {now} />
        {/each}
      </div>
    {/if}
    {#if updated}
      <p class="text-xs text-muted-foreground">{updated}</p>
    {/if}
  {/if}
{/snippet}

{#if heading}
  <div class="@container" data-testid="account-row">
    <div class="flex min-h-9 items-center gap-3.5">
      {@render heading()}
      {@render actions()}
    </div>
    <div class="space-y-1.5 sm:pl-[1.875rem]">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
        {@render details("text-foreground")}
      </div>
      {@render usageLines()}
    </div>
  </div>
{:else}
  <div class="@container flex flex-col gap-1.5" data-testid="account-row">
    <div class="flex items-start gap-2">
      <span class="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {@render details("text-sm")}
      </span>
      {@render actions()}
    </div>
    {@render usageLines()}
  </div>
{/if}
