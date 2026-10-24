<script lang="ts">
  import type { ConnectedProviderRecord } from "./providerRow";
  import type { AccountRowSlot } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
  import { cn, useInterval } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Duration, Effect } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import { eq, ModelRPCClient } from "$lib/effect";
  import { useFeatureFlag } from "$lib/hooks";
  import AccountRow from "./AccountRow.svelte";
  import AddConnections from "./AddConnections.svelte";
  import { AccountSharing } from "./accountSharing.svelte";
  import ProviderGroup from "./ProviderGroup.svelte";
  import ProviderGroupSkeleton from "./ProviderGroupSkeleton.svelte";
  import ProvidersError from "./ProvidersError.svelte";
  import { groupByProvider, toProviderRow } from "./providerRow";
  import { summarizeProvider } from "./providerSummary";
  import { RefreshingIndicator } from "./refreshingIndicator.svelte";
  import SharePoolDialog from "./SharePoolDialog.svelte";

  const providersQuery = useZeroQuery(() => queries.ai.modelProviders({}));
  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const accountSharing = new AccountSharing();
  const headingId = $props.id();

  const rows = $derived(
    ((providersQuery.current ?? []) as ConnectedProviderRecord[]).map(toProviderRow),
  );
  const groups = $derived(groupByProvider(rows));
  const sharing = $derived(circleAgentFlag.flagValue ? accountSharing : undefined);

  let now = $state(new Date());

  useInterval(() => ({
    time: Duration.minutes(1),
    autoStart: true,
    execute: () => (now = new Date()),
  }));

  const refreshing = new RefreshingIndicator();

  const usageRefresh = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["model-provider", "refresh-account-usage"],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* ModelRPCClient;

        return yield* client.RefreshAccountUsage({});
      }),
    }),
  );

  $effect(() => refreshing.track(providersQuery.incompleteWithData));

  $effect(() => {
    if (rows.length > 0 && usageRefresh.isIdle) usageRefresh.mutate(undefined);
  });
</script>

{#snippet accountRow({ row, meters, isNext, heading }: AccountRowSlot)}
  <AccountRow {row} {now} {sharing} {isNext} {meters} {heading} />
{/snippet}

<SharePoolDialog sharing={accountSharing} />

<section class="mb-8 space-y-2" aria-labelledby={headingId}>
  <h2 id={headingId} class="text-sm font-medium text-muted-foreground">
    {m.settings_agents_providers_heading()}
  </h2>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#if providersQuery.error}
      <ProvidersError onRetry={() => providersQuery.refetch()} />
    {:else if providersQuery.loading}
      <ProviderGroupSkeleton />
    {:else}
      {#if refreshing.visible}
        <div
          class="flex items-center gap-1.5 border-b border-border/70 bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground sm:px-5"
          aria-live="polite"
          data-testid="providers-refreshing"
        >
          <LoaderCircle class="size-3.5 animate-spin" />
          {m.common_status_refreshing()}
        </div>
      {/if}

      {#each groups as group, index (group.provider)}
        <ProviderGroup
          provider={group.provider}
          accounts={group.accounts}
          summary={summarizeProvider(group.accounts, now)}
          {now}
          ranked
          row={accountRow}
          class={cn(index > 0 && "border-t border-border/70")}
        />
      {/each}
      <AddConnections hasAnyProvidersConnected={rows.length > 0} />
    {/if}
  </div>
</section>
