<script lang="ts">
  import type { DevJobListState } from "@reintersect/backend/devClient";
  import { DevJobListStateSchema } from "@reintersect/backend/devClient";
  import { Button, Separator, Table, Tabs } from "@reintersect/ui";
  import { createMutation, createQuery, keepPreviousData } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { PersistedState } from "runed";
  import { devQueuesClient } from "$lib/devtools/queues/devQueuesClient";
  import { eq } from "$lib/effect/client";
  import QueueJobDetails from "./QueueJobDetails.svelte";

  interface Props {
    jobId: string;
    isPaused: boolean;
  }

  const { jobId, isPaused }: Props = $props();

  const PAGE_SIZE = 50;

  const selectedState = new PersistedState<DevJobListState>(
    "reintersect::devtools::selectedQueueState",
    "waiting",
    {
      storage: "session",
    },
  );

  let offset = $state(0);
  let selectedJobId = $state<string | null>(null);

  const jobsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["devtools", "queues", jobId, selectedState.current, offset],
      refetchInterval: 2000,
      placeholderData: keepPreviousData,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.listJobs({
          path: { jobId },
          urlParams: { state: selectedState.current, offset, limit: PAGE_SIZE },
        });
      }),
    }),
  );

  const pauseMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (paused: boolean) {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.setQueuePaused({ path: { jobId }, payload: { paused } });
      }),
    }),
  );

  const removeMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.removeJob({ path: { jobId, id } });
      }),
    }),
  );

  const retryMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.retryJob({ path: { jobId, id } });
      }),
    }),
  );

  const jobs = $derived(jobsQuery.data?.jobs ?? []);
  const total = $derived(jobsQuery.data?.total ?? 0);
  const rangeEnd = $derived(Math.min(offset + PAGE_SIZE, total));
  const mutationError = $derived(
    pauseMutation.error ?? removeMutation.error ?? retryMutation.error,
  );

  const formatRelative = (ms: number) => {
    const seconds = Math.max(0, Math.floor((Date.now() - ms) / 1000));

    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;

    return `${Math.floor(seconds / 3600)}h ago`;
  };
</script>

<div class="flex flex-col gap-2">
  <div class="flex flex-row items-center justify-between gap-2">
    <p class="font-mono text-sm">{jobId}</p>
    <Button
      variant="outline"
      size="sm"
      disabled={pauseMutation.isPending}
      onclick={() => pauseMutation.mutate(!isPaused)}
    >
      {isPaused ? "Resume" : "Pause"}
    </Button>
  </div>
  <Tabs.Root bind:value={selectedState.current} onValueChange={() => (offset = 0)}>
    <Tabs.List>
      {#each DevJobListStateSchema.literals as state (state)}
        <Tabs.Trigger value={state}>{state}</Tabs.Trigger>
      {/each}
    </Tabs.List>
  </Tabs.Root>
  {#if total === 0}
    <p class="text-xs text-muted-foreground">No jobs in this state</p>
  {:else}
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head>Name</Table.Head>
          <Table.Head>Id</Table.Head>
          <Table.Head>Attempts</Table.Head>
          <Table.Head>Created</Table.Head>
          <Table.Head>Failed reason</Table.Head>
          <Table.Head>Actions</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#each jobs as job (job.id)}
          <Table.Row>
            <Table.Cell>
              <button
                type="button"
                class="text-left hover:underline"
                onclick={() => (selectedJobId = job.id)}
              >
                {job.name}
              </button>
            </Table.Cell>
            <Table.Cell>
              <button
                type="button"
                class="text-left font-mono text-xs hover:underline"
                onclick={() => (selectedJobId = job.id)}
              >
                {job.id}
              </button>
            </Table.Cell>
            <Table.Cell>{job.attemptsMade}</Table.Cell>
            <Table.Cell>{formatRelative(job.timestamp)}</Table.Cell>
            <Table.Cell>
              <div class="max-w-48 truncate text-xs">
                {Option.getOrNull(job.failedReason) ?? ""}
              </div>
            </Table.Cell>
            <Table.Cell>
              <div class="flex flex-row gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  class="border-red-500"
                  disabled={job.state === "active" || removeMutation.isPending}
                  onclick={() =>
                    removeMutation.mutate(job.id, {
                      onSuccess: () => {
                        if (selectedJobId === job.id) selectedJobId = null;
                      },
                    })}
                >
                  Cancel
                </Button>
                {#if job.state === "failed"}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={retryMutation.isPending}
                    onclick={() => retryMutation.mutate(job.id)}
                  >
                    Retry
                  </Button>
                {/if}
              </div>
            </Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>
    <div class="flex flex-row items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={offset === 0}
        onclick={() => (offset = Math.max(0, offset - PAGE_SIZE))}
      >
        Prev
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={offset + PAGE_SIZE >= total}
        onclick={() => (offset = offset + PAGE_SIZE)}
      >
        Next
      </Button>
      <p class="text-xs text-muted-foreground">{offset}–{rangeEnd} of {total}</p>
    </div>
  {/if}
  {#if jobsQuery.error}
    <p class="text-xs text-destructive">{jobsQuery.error.message}</p>
  {/if}
  {#if mutationError}
    <p class="text-xs text-destructive">{mutationError.message}</p>
  {/if}
  {#if selectedJobId !== null}
    <Separator />
    <QueueJobDetails {jobId} id={selectedJobId} onClose={() => (selectedJobId = null)} />
  {/if}
</div>
