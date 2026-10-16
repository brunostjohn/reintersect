<script lang="ts">
  import type { ToolSearchQueryView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { toolkitConnectorOf } from "./searchConnectorTools";
  import ToolkitMark from "./ToolkitMark.svelte";
  import { useToolkitNames } from "./useToolkitNames.svelte";

  interface Props {
    queries: ReadonlyArray<ToolSearchQueryView>;
  }

  const { queries }: Props = $props();

  const apps = useIntegrationInstalledApps();

  const connectors = $derived(apps?.connectors ?? []);
  const catalogToolkits = $derived(
    Array.dedupe(
      Array.filter(
        Array.flatMap(queries, ({ toolkits }) => toolkits),
        (toolkit) => toolkitConnectorOf(toolkit, connectors) === undefined,
      ),
    ),
  );
  const toolkitNames = useToolkitNames(() => catalogToolkits);

  const nameOf = (toolkit: string) =>
    toolkitConnectorOf(toolkit, connectors)?.name ?? toolkitNames.nameFor(toolkit);
</script>

<ul
  class="bg-muted/30 divide-y overflow-hidden rounded-md border text-xs"
  data-tool-search-findings
>
  {#each queries as query (query.index)}
    <li class="flex flex-col gap-1.5 px-3 py-2">
      <p class="text-foreground/90 leading-5 text-pretty break-words">{query.useCase}</p>
      {#if query.toolkits.length === 0}
        <p class="text-muted-foreground leading-5">{m.agents_activity_tool_search_found_none()}</p>
      {:else}
        <ul
          class="flex flex-wrap items-center gap-x-3 gap-y-1"
          aria-label={m.agents_activity_tool_search_found_label()}
        >
          {#each query.toolkits as toolkit (toolkit)}
            <li class="text-muted-foreground flex min-w-0 items-center gap-1.5 leading-5">
              <ToolkitMark
                {toolkit}
                name={nameOf(toolkit)}
                connector={toolkitConnectorOf(toolkit, connectors)}
              />
              <span class="truncate">{nameOf(toolkit)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </li>
  {/each}
</ul>
