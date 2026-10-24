<script lang="ts">
  import type { ProviderRow } from "./providerRow";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, RadioGroup, Skeleton } from "@reintersect/ui";
  import { planLabel } from "./accountUsage";
  import ProviderIcon from "./ProviderIcon.svelte";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    accounts: readonly ProviderRow[];
    loading: boolean;
    failed: boolean;
    locked: boolean;
    picked: string | null;
    onPick: (authId: string) => void;
    onRetry: () => void;
  }

  const { accounts, loading, failed, locked, picked, onPick, onRetry }: Props = $props();

  const id = $props.id();

  const ROW = "flex min-h-11 items-center gap-3 px-3 py-2";
  const PLAN_PILL =
    "shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted-foreground ring-1 ring-inset ring-border";

  const nameOf = (account: ProviderRow) =>
    account.accountEmail ?? providerDisplayName(account.provider);
</script>

{#snippet plan(account: ProviderRow)}
  {#if planLabel(account)}
    <span class={PLAN_PILL}>{planLabel(account)}</span>
  {/if}
{/snippet}

<div class="space-y-2">
  <span id="{id}-label" class="block text-sm font-medium">
    {m.settings_agents_pool_share_pick()}
  </span>

  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#if failed && accounts.length === 0}
      <div class="{ROW} justify-between" role="alert">
        <span class="text-[13px] text-muted-foreground">
          {m.settings_agents_providers_load_failed()}
        </span>
        <Button variant="outline" size="sm" class="h-8 shrink-0" onclick={onRetry}>
          <RotateCcw class="size-3.5" />
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if loading && accounts.length === 0}
      {#each [0, 1] as row (row)}
        <div class={[ROW, row > 0 && "border-t border-border/70"]}>
          <Skeleton class="size-4 shrink-0 rounded" />
          <Skeleton class="h-4 w-40 max-w-full" />
          <Skeleton class="ml-auto size-4 shrink-0 rounded-full" />
        </div>
      {/each}
    {:else if accounts.length === 0}
      <p class="{ROW} text-[13px] text-muted-foreground">{m.settings_agents_pool_share_none()}</p>
    {:else if locked}
      {#each accounts as account (account.id)}
        <div class={ROW}>
          <ProviderIcon provider={account.provider} />
          <span class="min-w-0 flex-1 truncate text-sm">{nameOf(account)}</span>
          {@render plan(account)}
        </div>
      {/each}
    {:else}
      <RadioGroup.Root
        value={picked ?? ""}
        onValueChange={onPick}
        aria-labelledby="{id}-label"
        class="gap-0"
      >
        {#each accounts as account, index (account.id)}
          <label
            for="{id}-{account.id}"
            class={[
              ROW,
              "cursor-pointer transition-colors [@media(hover:hover)]:hover:bg-accent/40",
              index > 0 && "border-t border-border/70",
            ]}
          >
            <ProviderIcon provider={account.provider} />
            <span class="min-w-0 flex-1 truncate text-sm">{nameOf(account)}</span>
            {@render plan(account)}
            <RadioGroup.Item id="{id}-{account.id}" value={account.id} class="shrink-0" />
          </label>
        {/each}
      </RadioGroup.Root>
    {/if}
  </div>
</div>
