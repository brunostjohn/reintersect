<script lang="ts">
  import type { ProviderRow } from "./providerRow";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, useTimestamp } from "@reintersect/ui";
  import AccountMenu from "./AccountMenu.svelte";
  import AccountMenuButton from "./AccountMenuButton.svelte";
  import AccountStatusBadge from "./AccountStatusBadge.svelte";
  import AccountUsageLine from "./AccountUsageLine.svelte";
  import { accountIdentity } from "./accountIdentity";
  import { accountUsage, meterKey } from "./accountUsage";
  import UsageMeter from "./UsageMeter.svelte";

  interface Props {
    row: ProviderRow;
    now: Date;
    isNext: boolean;
    meters: "bars" | "text";
  }

  const { row, now, isNext, meters }: Props = $props();

  const usage = $derived(accountUsage(row, now));
  const identity = $derived(accountIdentity(row, usage.accountLabel));

  const updatedTimestamp = useTimestamp(() => ({ time: usage.staleSince ?? now }));
  const updated = $derived(
    usage.staleSince === null ? null : m.common_status_updated_at({ time: updatedTimestamp.time }),
  );
</script>

<AccountMenu {row} class="py-2.5">
  {#snippet children({ openReconnect })}
    <div class="@container flex flex-col gap-1.5" data-testid="account-row">
      <div class="flex items-start gap-2">
        <span class="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span class="min-w-0 max-w-full text-sm [overflow-wrap:anywhere]"
            >{identity.accountName}</span
          >
          {#if identity.kindLabel}
            <span
              class="min-w-0 max-w-full text-[13px] text-muted-foreground [overflow-wrap:anywhere]"
              >{identity.kindLabel}</span
            >
          {/if}
          {#if usage.planLabel}
            <span
              class="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted-foreground ring-1 ring-inset ring-border"
              >{usage.planLabel}</span
            >
          {/if}
          <AccountStatusBadge {usage} {now} {isNext} />
        </span>

        <span class="flex h-7 shrink-0 items-center gap-1.5">
          {#if row.needsReconnect}
            <Button
              variant="outline"
              size="sm"
              class="-my-0.5 h-8 shrink-0 px-2 @sm:px-2.5"
              aria-label={m.settings_agents_account_reconnect_label({
                account: identity.accessibleName,
              })}
              onclick={openReconnect}
            >
              <RotateCcw class="size-3.5" />
              <span class="hidden @sm:inline">{m.common_actions_reconnect()}</span>
            </Button>
          {/if}
          <AccountMenuButton accessibleName={identity.accessibleName} />
        </span>
      </div>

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
          <div class="mt-0.5 grid gap-3 @sm:grid-cols-2 @sm:gap-x-6">
            {#each usage.meters as meter (meterKey(meter))}
              <UsageMeter {meter} {now} />
            {/each}
          </div>
        {/if}
        {#if updated}
          <p class="text-xs text-muted-foreground">{updated}</p>
        {/if}
      {/if}
    </div>
  {/snippet}
</AccountMenu>
