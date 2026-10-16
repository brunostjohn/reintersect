<script lang="ts">
  import type { AppDetail } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import AppRuntimeLogEntry from "./AppRuntimeLogEntry.svelte";
  import { appsFailureLine } from "./appFailures";
  import { appRuntimeLogsQueryOptions } from "./appsQueries";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const logsQuery = createQuery(() => ({
    ...appRuntimeLogsQueryOptions(app.id),
    enabled: app.hosting === "Hosted",
  }));

  const entries = $derived(logsQuery.data ?? []);
  const versionNumbers = $derived(new Map(app.versions.map(({ id, number }) => [id, number])));
</script>

{#if app.hosting !== "Hosted"}
  <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 text-center">
    <h2 class="text-sm font-medium">{m.apps_logs_self_hosted_title()}</h2>
    <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_logs_self_hosted_description()}
    </p>
  </div>
{:else}
  <div class="mb-3 flex items-center justify-between gap-3">
    <p class="text-[13px] text-muted-foreground">{m.apps_logs_retention()}</p>
    <Button
      variant="outline"
      class="h-8 shrink-0 rounded-full px-3 text-[13px]"
      disabled={logsQuery.isFetching}
      onclick={() => void logsQuery.refetch()}
    >
      {#if logsQuery.isFetching}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {:else}
        <RefreshCw class="size-3.5" aria-hidden="true" />
      {/if}
      {m.apps_logs_refresh()}
    </Button>
  </div>

  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#if logsQuery.isError}
      <div class="flex min-h-40 flex-col items-center justify-center px-6 py-8 text-center">
        <h2 class="text-sm font-medium" role="alert">
          {appsFailureLine(logsQuery.error, m.apps_logs_load_failed())}
        </h2>
        <Button
          variant="outline"
          class="mt-4 h-8 rounded-full px-3 text-[13px]"
          onclick={() => void logsQuery.refetch()}
        >
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if logsQuery.isPending}
      <div
        class="divide-y divide-muted-foreground/20"
        role="status"
        aria-label={m.apps_logs_loading()}
      >
        {#each [0, 1, 2] as row (row)}
          <div class="space-y-2 px-4 py-3.5">
            <Skeleton class="h-4 w-52" />
            <Skeleton class="h-3 w-32" />
          </div>
        {/each}
      </div>
    {:else if entries.length === 0}
      <div class="px-5 py-8 text-center">
        <h2 class="text-sm font-medium">{m.apps_logs_empty_title()}</h2>
        <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
          {m.apps_logs_empty_description()}
        </p>
      </div>
    {:else}
      <ul class="divide-y divide-muted-foreground/20">
        {#each entries as entry, index (index)}
          <AppRuntimeLogEntry {entry} versionNumber={versionNumbers.get(entry.versionId)} />
        {/each}
      </ul>
    {/if}
  </div>
{/if}
