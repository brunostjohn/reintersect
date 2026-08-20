<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { Badge, Button } from "@reintersect/ui";
  import { createMutation, createQuery, type QueryStatus } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import JSONViewer from "$lib/devtools/JSONViewer.svelte";
  import { devQueuesClient } from "$lib/devtools/queues/devQueuesClient";
  import { eq } from "$lib/effect/client";

  interface Props {
    jobId: string;
    id: string;
    onClose?: () => void;
  }

  const { jobId, id, onClose }: Props = $props();

  const jobQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["devtools", "queues", jobId, "job", id],
      refetchInterval: (query: { state: { status: QueryStatus } }) =>
        query.state.status === "error" ? false : 3000,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.getJob({ path: { jobId, id } });
      }),
    }),
  );

  const removeMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (targetId: string) {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.removeJob({ path: { jobId, id: targetId } });
      }),
    }),
  );

  const retryMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (targetId: string) {
        const client = yield* devQueuesClient;

        return yield* client.DevQueues.retryJob({ path: { jobId, id: targetId } });
      }),
    }),
  );

  const parseJson = (value: string): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  };

  const job = $derived(jobQuery.data);
  const mutationError = $derived(removeMutation.error ?? retryMutation.error);
  const dataText = $derived(job?.data);
  const optsText = $derived(job?.opts);
  const returnvalueText = $derived(job?.returnvalue);
  const parsedData = $derived(dataText === undefined ? undefined : parseJson(dataText));
  const parsedOpts = $derived(optsText === undefined ? undefined : parseJson(optsText));
  const parsedReturnvalue = $derived(
    returnvalueText === undefined ? undefined : parseJson(returnvalueText),
  );

  const formatTime = (ms: number | null) => (ms === null ? "—" : new Date(ms).toLocaleTimeString());
</script>

{#if jobQuery.error}
  <p class="text-xs text-destructive">{jobQuery.error.message}</p>
{/if}

{#if job}
  {@const failedReason = Option.getOrNull(job.failedReason)}
  <div class="flex flex-col gap-2">
    <div class="flex flex-row items-center justify-between gap-2">
      <div class="flex flex-row items-center gap-2">
        <p class="font-mono text-sm">{job.name}</p>
        <Badge variant="outline">{job.state}</Badge>
      </div>
      <div class="flex flex-row items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          class="border-red-500"
          disabled={job.state === "active" || removeMutation.isPending}
          onclick={() => removeMutation.mutate(id, { onSuccess: () => onClose?.() })}
        >
          Cancel
        </Button>
        {#if job.state === "failed"}
          <Button
            variant="outline"
            size="sm"
            disabled={retryMutation.isPending}
            onclick={() => retryMutation.mutate(id)}
          >
            Retry
          </Button>
        {/if}
        <Button variant="outline" size="sm" onclick={() => onClose?.()}>
          <X class="size-4" />
        </Button>
      </div>
    </div>
    {#if job.redacted}
      <p class="text-xs text-amber-500">payload redacted (sensitive job)</p>
    {/if}
    <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs md:grid-cols-3">
      <p>Attempts: {job.attemptsMade}</p>
      <p>Delay: {job.delay}ms</p>
      <p>Created: {formatTime(job.timestamp)}</p>
      <p>Processed: {formatTime(Option.getOrNull(job.processedOn))}</p>
      <p>Finished: {formatTime(Option.getOrNull(job.finishedOn))}</p>
    </div>
    <div>
      <p class="text-xs font-semibold">data</p>
      <JSONViewer data={parsedData} />
    </div>
    <div>
      <p class="text-xs font-semibold">opts</p>
      <JSONViewer data={parsedOpts} />
    </div>
    <div>
      <p class="text-xs font-semibold">returnvalue</p>
      <JSONViewer data={parsedReturnvalue} />
    </div>
    {#if job.stacktrace.length > 0}
      <div>
        <p class="text-xs font-semibold">stacktrace</p>
        <pre class="max-h-40 overflow-auto text-xs">{job.stacktrace.join("\n")}</pre>
      </div>
    {/if}
    {#if failedReason !== null}
      <p class="text-xs text-destructive">{failedReason}</p>
    {/if}
    {#if mutationError}
      <p class="text-xs text-destructive">{mutationError.message}</p>
    {/if}
  </div>
{/if}
