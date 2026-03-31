<script lang="ts">
  import { Badge, Button, Separator, Table } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import deepEqual from "deep-equal";
  import { useZero } from "$lib/components/zero";
  import JSONViewer from "$lib/devtools/JSONViewer.svelte";

  interface Props {
    hash: string;
  }

  const { hash }: Props = $props();

  const z = useZero();

  const viewFound = $derived(z.__views.get(hash));
  const { queryName, queryArgs, view } = $derived(
    viewFound ? viewFound : { queryName: "", queryArgs: {}, view: null },
  );

  const details = $derived(view?.details);

  const queryInfo = createQuery(() => ({
    queryKey: ["zero-inspector", "query", hash],
    enabled: !!hash,
    cacheTime: 0,
    queryFn: async () => {
      const inspector = await z.current?.inspector.client.queries();
      const foundQuery = inspector?.find(
        (q) => q.name === queryName && Array.isArray(q.args) && deepEqual(q.args[0], queryArgs),
      );
      const analysis = await foundQuery?.analyze();
      const metrics = {
        hydrateClient: foundQuery?.hydrateClient,
        hydrateServer: foundQuery?.hydrateServer,
        hydrateTotal: foundQuery?.hydrateTotal,
        updateClientP50: foundQuery?.updateClientP50,
        updateServerP50: foundQuery?.updateServerP50,
        updateClientP95: foundQuery?.updateClientP95,
        updateServerP95: foundQuery?.updateServerP95,
        queryMaterializationClient: foundQuery?.metrics?.["query-materialization-client"].count(),
        queryMaterializationServer: foundQuery?.metrics?.["query-materialization-server"].count(),
        queryMaterializationEndToEnd:
          foundQuery?.metrics?.["query-materialization-end-to-end"].count(),
        queryUpdateClient: foundQuery?.metrics?.["query-update-client"].count(),
        queryUpdateServer: foundQuery?.metrics?.["query-update-server"].count(),
      };

      return {
        inspectorResult: foundQuery,
        analysis,
        metrics,
        ttl: foundQuery?.ttl,
        rowCount: foundQuery?.rowCount,
      };
    },
  }));
</script>

<div class="flex h-full max-h-full flex-col gap-2 px-4">
  <p class="text-xl font-semibold">{queryName}</p>
  <div class="flex flex-row flex-wrap gap-2">
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Hash:</p>
      <pre><code class="text-xs">{hash}</code></pre>
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Status:</p>
      {#if details?.type === "complete"}
        <Badge variant="secondary">Complete</Badge>
      {:else if details?.type === "error"}
        <Badge variant="destructive">Error</Badge>
      {:else if details?.type === "unknown"}
        <Badge variant="outline">Loading</Badge>
      {/if}
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Overriden:</p>
      <Badge variant="secondary">{view?.overriden ? "Yes" : "No"}</Badge>
    </div>
    <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Refcount:</p>
      <Badge variant="secondary">{view?.refCount}</Badge>
    </div>
    {#if queryInfo.isSuccess && queryInfo.data && queryInfo.data.ttl}
      <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
        <p class="text-sm font-semibold">TTL:</p>
        <Badge variant="secondary">{queryInfo.data.ttl.toString()}</Badge>
      </div>
    {/if}
    {#if queryInfo.isSuccess && queryInfo.data && queryInfo.data.rowCount}
      <div class="flex flex-row items-center gap-2 rounded-full border px-3 py-2">
        <p class="text-sm font-semibold">Row Count:</p>
        <Badge variant="secondary">{queryInfo.data.rowCount}</Badge>
      </div>
    {/if}
  </div>
  <Separator />
  <p class="text-md font-semibold">Actions:</p>
  <div class="flex flex-row flex-wrap gap-2">
    <Button variant="outline" class="border-green-500" onclick={() => view?.resetToOriginal()}
      >Return to original</Button
    >
    <Button variant="outline" class="border-yellow-500" onclick={() => view?.overrideLoading()}
      >Trigger Loading</Button
    >
    <Button variant="outline" class="border-blue-500" onclick={() => view?.overrideIncomplete()}
      >Trigger Incomplete</Button
    >
    <Button variant="outline" class="border-purple-500" onclick={() => view?.overrideEmpty()}
      >Trigger Not Found</Button
    >
    <Button variant="outline" class="border-red-500" onclick={() => view?.overrideError()}
      >Trigger Error</Button
    >
  </div>
  <Separator />
  <p class="text-md font-semibold">Arguments:</p>
  <JSONViewer data={queryArgs} />
  <Separator />
  {#if queryInfo.isSuccess && queryInfo.data && queryInfo.data.metrics}
    <div class="h-max">
      <Table.Root class="h-max">
        <Table.Header>
          <Table.Row>
            <Table.Head class="w-[100px]">Metric</Table.Head>
            <Table.Head>Count</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each Object.entries(queryInfo.data.metrics) as [ metric, value ] (metric)}
            <Table.Row>
              <Table.Cell class="font-medium">{metric}</Table.Cell>
              <Table.Cell>
                {#if typeof value === "number"}
                  {Number(value).toFixed(2)}
                {:else if value === null}
                  <pre><code class="text-xs">null</code></pre>
                {:else if value === undefined}
                  <pre><code class="text-xs">undefined</code></pre>
                {:else if typeof value === "object"}
                  <pre><code class="text-xs">{JSON.stringify(value, null, 2)}</code></pre>
                {/if}
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>
    <Separator />
  {/if}
  <p class="text-md font-semibold">Result:</p>
  <JSONViewer data={view?.current} />
  {#if queryInfo.isSuccess && queryInfo.data && queryInfo.data.analysis}
    <Separator />
    <p class="text-md font-semibold">Analysis:</p>
    <JSONViewer data={queryInfo.data.analysis} />
  {/if}
</div>
