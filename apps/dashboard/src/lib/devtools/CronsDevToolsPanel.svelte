<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Badge, Button, Table } from "@reintersect/ui";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { toast } from "svelte-sonner";
  import { devCronsClient } from "$lib/devtools/cronsDevClient";
  import { eq } from "$lib/effect/client";

  const REFETCH_INTERVAL_MS = 5000;
  const HEAD_CLASS = "sticky top-0 z-10 h-9 border-b bg-background px-3 text-xs font-medium";

  const cronsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["devtools", "crons"],
      refetchInterval: REFETCH_INTERVAL_MS,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* devCronsClient;

        return yield* client.DevCrons.listCrons();
      }),
    }),
  );
  const runMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (schedulerId: string) {
        const client = yield* devCronsClient;

        return yield* client.DevCrons.runCron({ path: { schedulerId } });
      }),
    }),
  );

  const crons = $derived(
    [...(cronsQuery.data ?? [])].sort((a, b) => a.schedulerId.localeCompare(b.schedulerId)),
  );
  const runningSchedulerId = $derived(runMutation.isPending ? runMutation.variables : undefined);

  const formatDuration = (millis: number) => {
    const seconds = Math.max(0, Math.floor(millis / 1000));

    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
    if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;

    return `${Math.floor(seconds / 86_400)}d`;
  };

  const runNow = (schedulerId: string) =>
    runMutation.mutate(schedulerId, {
      onSuccess: ({ id }) => {
        toast.success(`Enqueued ${id}`);
      },
      onError: (error) => {
        toast.error("Failed to enqueue the cron run.", { description: error.message });
      },
      onSettled: () => {
        void cronsQuery.refetch();
      },
    });
</script>

<div class="flex h-full max-h-[500px] flex-col gap-4 overflow-hidden px-4">
  <div class="shrink-0">
    <p class="text-xl font-semibold">Crons</p>
    <p class="text-sm text-muted-foreground">
      Fire any registered cron on demand instead of waiting for its next tick.
    </p>
  </div>

  {#if cronsQuery.error}
    <p class="max-h-16 shrink-0 overflow-y-auto text-xs text-destructive">
      {cronsQuery.error.message}
    </p>
  {/if}

  {#if crons.length > 0}
    <Table.Root class="text-[13px]">
      <Table.Header>
        <Table.Row>
          <Table.Head class={HEAD_CLASS}>Scheduler</Table.Head>
          <Table.Head class={HEAD_CLASS}>Job</Table.Head>
          <Table.Head class={HEAD_CLASS}>Pattern</Table.Head>
          <Table.Head class={HEAD_CLASS}>Next run</Table.Head>
          <Table.Head class={HEAD_CLASS}>Last run</Table.Head>
          <Table.Head class={HEAD_CLASS}>Actions</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#each crons as cron (cron.schedulerId)}
          {@const lastRun = Option.getOrNull(cron.lastRun)}
          {@const isRunning = runningSchedulerId === cron.schedulerId}
          <Table.Row>
            <Table.Cell class="px-3 py-2 text-[13px]">
              <div class="flex flex-row items-center gap-2">
                <span class="font-mono">{cron.schedulerId}</span>
                {#if !cron.hasScheduler}
                  <Badge variant="outline">no scheduler</Badge>
                {/if}
              </div>
            </Table.Cell>
            <Table.Cell class="px-3 py-2 font-mono text-[13px]">{cron.jobId}</Table.Cell>
            <Table.Cell class="px-3 py-2 text-[13px]">
              <span class="font-mono">{cron.pattern}</span>
              <span class="text-muted-foreground"> {cron.timeZone}</span>
            </Table.Cell>
            <Table.Cell
              class="px-3 py-2 text-[13px]"
              title={new Date(cron.nextRunAt).toLocaleString()}
            >
              in {formatDuration(cron.nextRunAt - Date.now())}
            </Table.Cell>
            <Table.Cell class="px-3 py-2 text-[13px]">
              {#if lastRun}
                <div class="flex flex-row items-center gap-2">
                  <Badge variant={lastRun.state === "failed" ? "destructive" : "secondary"}>
                    {lastRun.state}
                  </Badge>
                  <span class="text-muted-foreground">
                    {formatDuration(Date.now() - lastRun.finishedOn)}
                    ago
                  </span>
                </div>
                {#if Option.isSome(lastRun.failedReason)}
                  <div class="max-w-64 truncate text-xs text-destructive">
                    {lastRun.failedReason.value}
                  </div>
                {/if}
              {:else}
                <span class="text-muted-foreground">never</span>
              {/if}
            </Table.Cell>
            <Table.Cell class="px-3 py-2 text-[13px]">
              <Button
                variant="outline"
                size="sm"
                disabled={isRunning}
                onclick={() => runNow(cron.schedulerId)}
              >
                {#if isRunning}
                  <LoaderCircle class="mr-2 size-3.5 animate-spin" />
                {/if}
                Run now
              </Button>
            </Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>
  {:else if cronsQuery.data}
    <p class="shrink-0 text-xs text-muted-foreground">No crons registered</p>
  {/if}
</div>
