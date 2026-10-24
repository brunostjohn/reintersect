<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { Snippet } from "svelte";
  import type { ProviderRow } from "./providerRow";
  import type { ProviderSummary } from "./providerSummary";
  import type { AccountRowSlot } from "./types";
  import { Collapsible, cn } from "@reintersect/ui";
  import AccountList from "./AccountList.svelte";
  import ProviderGroupHeader from "./ProviderGroupHeader.svelte";
  import ProviderHeading from "./ProviderHeading.svelte";

  interface Props {
    provider: ModelProvider;
    accounts: readonly ProviderRow[];
    summary: ProviderSummary;
    now: Date;
    ranked: boolean;
    row: Snippet<[AccountRowSlot]>;
    class?: string;
  }

  const { provider, accounts, summary, now, ranked, row, class: className }: Props = $props();

  const labelId = $props.id();
</script>

{#snippet heading()}
  <ProviderHeading {provider} {labelId} />
{/snippet}

<div class={cn("px-4 pt-2 sm:px-5", className)} data-testid="provider-group">
  {#if accounts.length > 1}
    <Collapsible.Root>
      <ProviderGroupHeader {provider} {summary} {now} {labelId} />

      <Collapsible.Content
        class="overflow-hidden motion-safe:data-[state=closed]:animate-collapsible-up motion-safe:data-[state=open]:animate-collapsible-down"
      >
        {#snippet child({ props })}
          <div {...props}>
            {#if !props.hidden}
              <AccountList
                {provider}
                {accounts}
                {now}
                {ranked}
                {labelId}
                {row}
                nextAccountId={summary.nextAccountId}
              />
            {/if}
          </div>
        {/snippet}
      </Collapsible.Content>
    </Collapsible.Root>
  {:else if accounts.length > 0}
    <ul aria-labelledby={labelId}>
      {#each accounts as account (account.id)}
        <li>{@render row({ row: account, meters: "bars", isNext: false, heading })}</li>
      {/each}
    </ul>
  {/if}
</div>
