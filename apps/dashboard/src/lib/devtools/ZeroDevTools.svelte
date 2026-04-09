<script lang="ts">
  import { Badge, Button, Separator, Table, Tabs } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { PersistedState } from "runed";
  import { useZero } from "$lib/components/zero/useZero";
  import MutatorDetails from "$lib/devtools/MutatorDetails.svelte";
  import ViewDetails from "$lib/devtools/ViewDetails.svelte";

  const z = useZero();

  const metricsQuery = createQuery(() => ({
    queryKey: ["zero-inspector", "metrics", z.clientID],
    queryFn: async () => {
      const metrics = await z.current?.inspector.metrics();

      return {
        queryMaterializationClient: metrics?.["query-materialization-client"]?.count?.(),
        queryMaterializationServer: metrics?.["query-materialization-server"]?.count?.(),
        queryMaterializationEndToEnd: metrics?.["query-materialization-end-to-end"]?.count?.(),
        queryUpdateClient: metrics?.["query-update-client"]?.count?.(),
        queryUpdateServer: metrics?.["query-update-server"]?.count?.(),
      };
    },
    cacheTime: 0,
    enabled: !!z.clientID,
  }));

  const selectedView = new PersistedState<string | null>(
    "reintersect::devtools::selectedView",
    null,
    {
      storage: "session",
    },
  );
  const selectedMutator = new PersistedState<string | null>(
    "reintersect::devtools::selectedMutator",
    null,
    {
      storage: "session",
    },
  );
  const selectedTab = new PersistedState<"queries" | "mutations" | "metrics" | "connection">(
    "reintersect::devtools::selectedTab",
    "queries",
    {
      storage: "session",
    },
  );
</script>

<Tabs.Root bind:value={selectedTab.current} class="h-full max-h-full">
  <Tabs.List>
    <Tabs.Trigger value="queries">Queries</Tabs.Trigger>
    <Tabs.Trigger value="mutations">Mutations</Tabs.Trigger>
    <Tabs.Trigger value="metrics">Client Metrics</Tabs.Trigger>
    <Tabs.Trigger value="connection">Connection</Tabs.Trigger>
  </Tabs.List>
  <Tabs.Content value="queries" class="h-full max-h-full">
    <div class="flex h-full max-h-full flex-row gap-2 overflow-hidden">
      <div class="h-full max-h-[500px] w-1/4 overflow-y-auto overflow-x-hidden">
        {#each z.__views.entries() as [ hash, { queryName } ] (hash)}
          <button
            type="button"
            class="mb-2 w-full rounded-md px-2 py-1 text-left transition-colors duration-300 hover:bg-muted"
            class:bg-muted={selectedView.current === hash}
            onclick={() => (selectedView.current = hash)}
          >
            <p>{queryName}</p>
            <pre><code class="text-[0.65rem]">{hash}</code></pre>
          </button>
        {/each}
      </div>
      <div class="h-full max-h-[500px] w-3/4 overflow-y-auto">
        {#if selectedView.current}
          <ViewDetails hash={selectedView.current} />
        {/if}
      </div>
    </div>
  </Tabs.Content>
  <Tabs.Content value="mutations">
    <div class="flex h-full max-h-full flex-row gap-2 overflow-hidden">
      <div class="h-full max-h-[500px] w-1/4 overflow-y-auto overflow-x-hidden">
        {#each z.__mutationMap.entries() as [ hash, { mutatorName, timestamp } ] (hash)}
          <button
            type="button"
            class="w-full rounded-md px-2 py-1 text-left transition-colors duration-300 hover:bg-muted"
            class:bg-muted={selectedMutator.current === hash}
            onclick={() => (selectedMutator.current = hash)}
          >
            <p>{mutatorName}</p>
            <p class="text-xs text-muted-foreground">{new Date(timestamp).toLocaleString()}</p>
            <pre><code class="text-[0.65rem]">{hash}</code></pre>
          </button>
        {:else}
          <p class="text-xs text-muted-foreground">No mutations found</p>
        {/each}
      </div>
      <div class="h-full max-h-[500px] w-3/4 overflow-y-auto">
        {#if selectedMutator.current}
          <MutatorDetails hash={selectedMutator.current} />
        {/if}
      </div>
    </div>
  </Tabs.Content>
  <Tabs.Content value="metrics">
    {#if metricsQuery.isSuccess && metricsQuery.data}
      <div class="h-max">
        <Table.Root class="h-max">
          <Table.Header>
            <Table.Row>
              <Table.Head>Metric</Table.Head>
              <Table.Head>Count</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each Object.entries(metricsQuery.data) as [ metric, value ] (metric)}
              <Table.Row>
                <Table.Cell>{metric}</Table.Cell>
                <Table.Cell>{value}</Table.Cell>
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>
    {/if}
  </Tabs.Content>
  <Tabs.Content value="connection">
    <div class="mb-2 flex w-fit flex-row items-center gap-2 rounded-full border px-3 py-2">
      <p class="text-sm font-semibold">Status:</p>
      {#if z.connection?.name === "connected"}
        <Badge variant="secondary">Connected</Badge>
      {:else if z.connection?.name === "error"}
        <Badge variant="destructive">Disconnected</Badge>
      {:else if z.connection?.name === "disconnected"}
        <Badge variant="outline">Disconnected</Badge>
      {:else if z.connection?.name === "needs-auth"}
        <Badge variant="outline">Needs Auth</Badge>
      {:else if z.connection?.name === "closed"}
        <Badge variant="outline">Closed</Badge>
      {:else if z.connection?.name === "connecting"}
        <Badge variant="outline">Connecting</Badge>
      {/if}
    </div>
    <Separator />
    <p class="text-md mt-2 font-semibold">Actions:</p>
    <div class="flex flex-row flex-wrap gap-2">
      <Button
        variant="outline"
        class="border-green-500"
        onclick={() => z.__setConnectionOverride(null)}
        >Reset Connection State</Button
      >
      <Button
        variant="outline"
        class="border-yellow-500"
        onclick={() => z.__setConnectionOverride({ name: "disconnected", reason: "test" })}
        >Trigger Disconnected</Button
      >
      <Button
        variant="outline"
        class="border-blue-500"
        onclick={() =>
          z.__setConnectionOverride({
            name: "needs-auth",
            reason: { type: "mutate", status: 401, body: "test" },
          })}
        >Trigger Needs Auth</Button
      >
      <Button
        variant="outline"
        class="border-red-500"
        onclick={() => z.__setConnectionOverride({ name: "error", reason: "test" })}
        >Trigger Error</Button
      >
      <Button
        variant="outline"
        class="border-red-500"
        onclick={() => z.__setConnectionOverride({ name: "closed", reason: "test" })}
        >Trigger Closed</Button
      >
    </div>
  </Tabs.Content>
</Tabs.Root>
