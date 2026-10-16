<script lang="ts">
  import type { AppDeliveriesPage, AppDelivery, AppDeliveryFilter, AppDetail } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pause from "@lucide/svelte/icons/pause";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { createInfiniteQuery, createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppDeliveryRow from "./AppDeliveryRow.svelte";
  import { appsFailureLine } from "./appFailures";
  import { appDeliveriesQueryOptions, appDeliveriesQueryPrefix } from "./appsQueries";

  const FILTERS = [
    { value: "all" as const, label: m.apps_deliveries_filter_all() },
    { value: "failed" as const, label: m.apps_deliveries_filter_failed() },
    { value: "dead" as const, label: m.apps_deliveries_filter_dead() },
  ];

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const queryClient = useQueryClient();

  let filter = $state<AppDeliveryFilter>("all");

  const deliveriesQuery = createInfiniteQuery(() => appDeliveriesQueryOptions(app.id, filter));

  const pages = $derived((deliveriesQuery.data?.pages ?? []) as ReadonlyArray<AppDeliveriesPage>);
  const deliveries = $derived(pages.flatMap((page) => page.deliveries));
  const pausedInstalls = $derived(pages[0]?.pausedInstalls ?? 0);
  const versionNumbers = $derived(new Map(app.versions.map(({ id, number }) => [id, number])));
  const canAct = $derived(app.archivedAt === null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: appDeliveriesQueryPrefix(app.id) });

  const replay = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (deliveryId: string) {
        const client = yield* AppsRPCClient;

        return yield* client.ReplayAppDelivery({ appId: app.id, deliveryId });
      }),
      onSuccess: () => void refresh(),
      onError: (error) => {
        toast.error(appsFailureLine(error, m.apps_deliveries_replay_failed()));
      },
    }),
  );

  const resume = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.ResumeAppDeliveries({ appId: app.id });
      }),
      onSuccess: () => void refresh(),
      onError: (error) => {
        toast.error(appsFailureLine(error, m.apps_deliveries_resume_failed()));
      },
    }),
  );

  const replayDelivery = (delivery: AppDelivery) => replay.mutate(delivery.id);
</script>

{#if pausedInstalls > 0}
  <div
    class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3"
    role="status"
  >
    <Pause class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <div class="min-w-0 flex-1 basis-56">
      <p class="text-sm font-medium">{m.apps_deliveries_paused_title({ count: pausedInstalls })}</p>
      <p class="mt-px text-[13px] text-muted-foreground">
        {m.apps_deliveries_paused_description()}
      </p>
    </div>
    {#if canAct}
      <Button
        class="h-8 shrink-0 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={resume.isPending}
        onclick={() => resume.mutate(undefined)}
      >
        {#if resume.isPending}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
        {/if}
        {m.apps_deliveries_resume()}
      </Button>
    {/if}
  </div>
{/if}

<fieldset class="mb-3 flex items-center gap-1">
  <legend class="sr-only">{m.apps_deliveries_filter_label()}</legend>
  {#each FILTERS as option (option.value)}
    <button
      type="button"
      aria-pressed={filter === option.value}
      class="h-7 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:text-foreground"
      onclick={() => (filter = option.value)}
    >
      {option.label}
    </button>
  {/each}
</fieldset>

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if deliveriesQuery.isError}
    <div class="flex min-h-40 flex-col items-center justify-center px-6 py-8 text-center">
      <h2 class="text-sm font-medium" role="alert">
        {appsFailureLine(deliveriesQuery.error, m.apps_deliveries_load_failed())}
      </h2>
      <Button
        variant="outline"
        class="mt-4 h-8 rounded-full px-3 text-[13px]"
        onclick={() => void deliveriesQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if deliveriesQuery.isPending}
    <div
      class="divide-y divide-muted-foreground/20"
      role="status"
      aria-label={m.apps_deliveries_loading()}
    >
      {#each [0, 1, 2, 3] as row (row)}
        <div class="flex items-start gap-3 px-4 py-3.5">
          <Skeleton class="size-4 rounded-full" />
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-44" />
            <Skeleton class="h-3 w-64" />
          </div>
        </div>
      {/each}
    </div>
  {:else if deliveries.length === 0}
    <div class="px-5 py-8 text-center">
      <h2 class="text-sm font-medium">
        {filter === "all" ? m.apps_deliveries_empty_title() : m.apps_deliveries_empty_filtered()}
      </h2>
      {#if filter === "all"}
        <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
          {m.apps_deliveries_empty_description()}
        </p>
      {/if}
    </div>
  {:else}
    <ul class="divide-y divide-muted-foreground/20">
      {#each deliveries as delivery (delivery.id)}
        <AppDeliveryRow
          {delivery}
          versionNumber={versionNumbers.get(delivery.versionId)}
          canReplay={canAct}
          replaying={replay.isPending && replay.variables === delivery.id}
          onReplay={replayDelivery}
        />
      {/each}
    </ul>
  {/if}
</div>

{#if deliveriesQuery.hasNextPage}
  <div class="mt-3 flex justify-center">
    <Button
      variant="outline"
      class="h-8 rounded-full px-3 text-[13px]"
      disabled={deliveriesQuery.isFetchingNextPage}
      onclick={() => void deliveriesQuery.fetchNextPage()}
    >
      {#if deliveriesQuery.isFetchingNextPage}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {/if}
      {m.apps_deliveries_load_more()}
    </Button>
  </div>
{/if}
