<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { ProviderRow } from "./providerRow";
  import { Collapsible, cn } from "@reintersect/ui";
  import AccountList from "./AccountList.svelte";
  import AccountRow from "./AccountRow.svelte";
  import ProviderGroupHeader from "./ProviderGroupHeader.svelte";
  import { summarizeProvider } from "./providerSummary";

  interface Props {
    provider: ModelProvider;
    accounts: readonly ProviderRow[];
    now: Date;
    class?: string;
  }

  const { provider, accounts, now, class: className }: Props = $props();

  const labelId = $props.id();

  const summary = $derived(summarizeProvider(accounts, now));
</script>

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
                {labelId}
                nextAccountId={summary.nextAccountId}
              />
            {/if}
          </div>
        {/snippet}
      </Collapsible.Content>
    </Collapsible.Root>
  {:else}
    <ProviderGroupHeader {provider} {summary} {now} {labelId} />

    <ul class="pb-1.5 sm:pl-[1.875rem]" aria-labelledby={labelId}>
      {#each accounts as row (row.id)}
        <li><AccountRow {row} {now} isNext={false} meters="bars" /></li>
      {/each}
    </ul>
  {/if}
</div>
