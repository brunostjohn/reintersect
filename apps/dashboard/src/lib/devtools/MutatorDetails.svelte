<script lang="ts">
  import { Badge, Button, Separator } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import JSONViewer from "$lib/devtools/JSONViewer.svelte";

  interface Props {
    hash: string;
  }

  const { hash }: Props = $props();

  const z = useZero();

  const mutator = $derived(
    z.__mutationMap.get(hash) ?? {
      mutatorName: "",
      args: {},
      timestamp: 0,
      serverResult: null,
      clientResult: null,
      clientTime: null,
      serverTime: null,
    },
  );
  const { mutatorName, args, timestamp, serverResult, clientResult, clientTime, serverTime } =
    $derived(mutator);
</script>

<div class="flex h-full max-h-full flex-col gap-2 px-4">
  <p class="text-xl font-semibold">{mutatorName}</p>
  <div class="flex flex-row flex-wrap gap-2">
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Hash:</p>
      <pre><code class="text-xs">{hash}</code></pre>
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Timestamp:</p>
      <Badge variant="secondary">{new Date(timestamp).toLocaleString()}</Badge>
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Client:</p>
      {#if clientResult?.type === "success"}
        <Badge variant="secondary">Complete</Badge>
      {:else if clientResult?.type === "error"}
        <Badge variant="destructive">Error</Badge>
      {:else if clientResult === null}
        <Badge variant="outline">Unresolved</Badge>
      {/if}
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Server:</p>
      {#if serverResult?.type === "success"}
        <Badge variant="secondary">Complete</Badge>
      {:else if serverResult?.type === "error"}
        <Badge variant="destructive">Error</Badge>
      {:else if serverResult === null}
        <Badge variant="outline">Unresolved</Badge>
      {/if}
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Client Time:</p>
      <Badge variant="secondary">{clientTime ? clientTime.toFixed(2) : "Unresolved"}ms</Badge>
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Server Time:</p>
      <Badge variant="secondary">{serverTime ? serverTime.toFixed(2) : "Unresolved"}ms</Badge>
    </div>
  </div>
  <Separator />
  <p class="text-md font-semibold">Arguments:</p>
  <JSONViewer data={args} />
  {#if clientResult}
    <Separator />
    <p class="text-md font-semibold">Client Result:</p>
    <JSONViewer data={clientResult} />
  {/if}
  {#if serverResult}
    <Separator />
    <p class="text-md font-semibold">Server Result:</p>
    <JSONViewer data={serverResult} />
  {/if}
</div>
