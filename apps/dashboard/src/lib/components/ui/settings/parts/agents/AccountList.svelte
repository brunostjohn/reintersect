<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { Snippet } from "svelte";
  import type { ProviderRow } from "./providerRow";
  import type { AccountRowSlot } from "./types";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Input } from "@reintersect/ui";
  import { accountList, filterAccounts } from "./accountOrder";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    provider: ModelProvider;
    accounts: readonly ProviderRow[];
    now: Date;
    ranked: boolean;
    nextAccountId: string | null;
    labelId: string;
    row: Snippet<[AccountRowSlot]>;
  }

  const { provider, accounts, now, ranked, nextAccountId, labelId, row }: Props = $props();

  let query = $state("");

  const list = $derived(
    ranked ? accountList({ accounts, now, query }) : filterAccounts({ accounts, query }),
  );
</script>

<div class="pb-1.5 sm:pl-[1.875rem]" data-testid="provider-accounts">
  {#if list.searchable}
    <div class="relative mb-2">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        bind:value={query}
        autocomplete="off"
        placeholder={m.settings_agents_accounts_filter_placeholder()}
        aria-label={m.settings_agents_accounts_filter_label({
          provider: providerDisplayName(provider),
        })}
        class="h-8 bg-transparent pl-8 text-base placeholder:text-[13px] md:text-[13px] [&::-webkit-search-cancel-button]:hidden"
      />
    </div>
    <div role="status">
      {#if list.rows.length === 0}
        <p class="py-2 text-[13px] text-muted-foreground">
          {m.settings_agents_accounts_no_match()}
        </p>
      {/if}
    </div>
  {/if}

  {#if list.rows.length > 0}
    <ul class="divide-y divide-border/70 border-t border-border/70" aria-labelledby={labelId}>
      {#each list.rows as account (account.id)}
        <li>
          {@render row({ row: account, meters: "text", isNext: account.id === nextAccountId })}
        </li>
      {/each}
    </ul>
  {/if}
</div>
