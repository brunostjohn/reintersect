<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AccountSharing } from "./accountSharing.svelte";
  import type { ProviderRow } from "./providerRow";
  import type { AccountMeters } from "./types";
  import { m } from "@reintersect/copy/messages";
  import AccountMenu from "./AccountMenu.svelte";
  import AccountRowBody from "./AccountRowBody.svelte";
  import AccountStatusBadge from "./AccountStatusBadge.svelte";
  import { accountIdentity } from "./accountIdentity";
  import { accountUsage } from "./accountUsage";
  import { toModelShareReserve } from "./poolRows";

  interface Props {
    row: ProviderRow;
    now: Date;
    isNext: boolean;
    meters: AccountMeters;
    sharing: AccountSharing | undefined;
    heading?: Snippet;
  }

  const { row, now, isNext, meters, sharing, heading }: Props = $props();

  const usage = $derived(accountUsage(row, now));
  const identity = $derived(accountIdentity(row, usage.accountLabel));
  const share = $derived(sharing?.shareOf(row.id));
  const sharedReserve = $derived(
    share === undefined ? undefined : toModelShareReserve(share.reservePercent),
  );
</script>

<AccountMenu {row} {sharing} {sharedReserve} class={heading ? "pb-4" : "py-2.5"}>
  {#snippet children({ openReconnect })}
    <AccountRowBody
      {identity}
      {usage}
      {now}
      {meters}
      hasMenu
      onReconnect={row.needsReconnect ? openReconnect : undefined}
      {heading}
    >
      {#snippet status()}
        {#if sharedReserve !== undefined}
          <span
            class="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-4 text-foreground"
            data-testid="account-shared"
            >{m.settings_agents_account_shared_chip()}</span
          >
        {/if}
        <AccountStatusBadge {usage} {now} {isNext} />
      {/snippet}
    </AccountRowBody>
  {/snippet}
</AccountMenu>
