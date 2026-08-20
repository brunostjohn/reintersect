<script lang="ts">
  import { Badge } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { PersistedState } from "runed";
  import { devQueuesClient } from "$lib/devtools/queues/devQueuesClient";
  import QueueJobsView from "$lib/devtools/queues/QueueJobsView.svelte";
  import { eq } from "$lib/effect/client";

  const queuesQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["devtools", "queues"],
      refetchInterval: 2000,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.listQueues();
      }),
    }),
  );

  const selectedQueue = new PersistedState<string | null>(
    "reintersect::devtools::selectedQueue",
    null,
    {
      storage: "session",
    },
  );

  const queues = $derived(
    [...(queuesQuery.data ?? [])].sort((a, b) => a.jobId.localeCompare(b.jobId)),
  );
  const selected = $derived(queues.find((queue) => queue.jobId === selectedQueue.current));
</script>

<div class="flex h-full max-h-[500px] flex-row overflow-hidden">
  <div class="w-1/4 overflow-y-auto border-r pr-2">
    {#if queuesQuery.error}
      <p class="p-2 text-xs text-destructive">{queuesQuery.error.message}</p>
    {/if}
    {#each queues as queue (queue.jobId)}
      <button
        type="button"
        class="mb-2 w-full rounded-md px-2 py-1 text-left transition-colors duration-300 hover:bg-muted"
        class:bg-muted={selectedQueue.current === queue.jobId}
        onclick={() => (selectedQueue.current = queue.jobId)}
      >
        <p class="truncate font-mono text-xs">{queue.jobId}</p>
        <div class="mt-1 flex flex-row flex-wrap gap-1">
          {#if queue.isPaused}
            <Badge variant="outline">paused</Badge>
          {/if}
          {#if queue.counts.waiting > 0}
            <Badge variant="secondary">waiting {queue.counts.waiting}</Badge>
          {/if}
          {#if queue.counts.active > 0}
            <Badge variant="secondary">active {queue.counts.active}</Badge>
          {/if}
          {#if queue.counts.failed > 0}
            <Badge variant="destructive">failed {queue.counts.failed}</Badge>
          {/if}
          {#if queue.counts.delayed > 0}
            <Badge variant="outline">delayed {queue.counts.delayed}</Badge>
          {/if}
        </div>
      </button>
    {/each}
  </div>
  <div class="w-3/4 overflow-y-auto pl-2">
    {#if selected}
      {#key selected.jobId}
        <QueueJobsView jobId={selected.jobId} isPaused={selected.isPaused} />
      {/key}
    {:else}
      <p class="p-2 text-sm text-muted-foreground">Select a queue</p>
    {/if}
  </div>
</div>
