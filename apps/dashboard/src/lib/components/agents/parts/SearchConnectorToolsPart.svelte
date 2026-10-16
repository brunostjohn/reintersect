<script lang="ts">
  import type { ChainPartProps, ToolkitTarget } from "./types";
  import { queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { Array, Option } from "effect";
  import { connectionsQueryOptions } from "$lib/components/agents/clientTools/createConnection/connectionQueries";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { internalToolkitSlug } from "$lib/components/connections";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { mcpConnectionStateOf } from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";
  import { useZeroQuery } from "$lib/components/zero";
  import { getSearchToolsActivity } from "./activity";
  import ChainStep from "./ChainStep.svelte";
  import PartActivity from "./PartActivity.svelte";
  import { toolkitTargetsOf, toolSearchViewOf } from "./searchConnectorTools";
  import ToolkitConnectRow from "./ToolkitConnectRow.svelte";
  import ToolSearchFindings from "./ToolSearchFindings.svelte";
  import { useToolkitNames } from "./useToolkitNames.svelte";

  interface Props extends ChainPartProps<"tool-SearchConnectorTools"> {
    disclosureKey?: string;
  }

  const { part, isLast, shimmer, disclosureKey }: Props = $props();

  const auth = useAuthContext();
  const apps = useIntegrationInstalledApps();
  const disclosure = useDisclosure(() => disclosureKey);

  const activity = $derived(getSearchToolsActivity(part));
  const view = $derived(
    part.state === "output-available"
      ? Option.getOrUndefined(toolSearchViewOf(part.output))
      : undefined,
  );
  const connectors = $derived(apps?.connectors ?? []);
  const unhealthyCatalog = $derived(
    Array.filterMap(view?.unhealthy ?? [], ({ toolkit, source }) =>
      Option.liftPredicate(toolkit, () => source === "composio"),
    ),
  );
  const toolkitNames = useToolkitNames(() => unhealthyCatalog);
  const targets = $derived(
    view === undefined
      ? []
      : toolkitTargetsOf({ view, connectors, toolkitName: toolkitNames.nameFor }),
  );

  const catalogSuggested = $derived(
    Array.some(targets, ({ kind, connector }) => kind === "suggestion" && connector === undefined),
  );
  const connectorSuggested = $derived(
    Array.some(targets, ({ kind, connector }) => kind === "suggestion" && connector !== undefined),
  );
  const catalogConnections = createQuery(() => ({
    ...connectionsQueryOptions(auth.memberId),
    enabled: catalogSuggested,
  }));
  const connectorConnections = useZeroQuery(() =>
    connectorSuggested ? queries.mcpConnections.mine({}) : undefined,
  );
  const connectionsKnown = $derived(
    !(catalogSuggested && catalogConnections.isPending) &&
      (!connectorSuggested ||
        connectorConnections.complete ||
        connectorConnections.error !== undefined),
  );

  const expandable = $derived(view !== undefined && view.queries.length > 0);
  const open = $derived(expandable && (disclosure.intent ?? false));
  const actionable = $derived(connectionsKnown && targets.length > 0);

  const connectedOf = ({ toolkit, connector }: ToolkitTarget) =>
    connector === undefined
      ? Array.some(
          catalogConnections.data ?? [],
          ({ toolkitSlug, status }) =>
            toolkitSlug === internalToolkitSlug(toolkit) && status === "ACTIVE",
        )
      : Array.some(
          connectorConnections.current ?? [],
          (connection) =>
            connection.connectorId === connector?.connectorId &&
            mcpConnectionStateOf(connection) === "connected",
        );
</script>

{#snippet findings()}
  {#if view}
    <ToolSearchFindings queries={view.queries} />
  {/if}
{/snippet}

{#snippet connectActions()}
  <ul
    class="bg-muted/30 divide-y overflow-hidden rounded-md border text-xs"
    data-tool-search-actions
  >
    {#each targets as target (`${target.kind}:${target.toolkit}`)}
      <ToolkitConnectRow {target} connected={connectedOf(target)} />
    {/each}
  </ul>
{/snippet}

<ChainStep
  {isLast}
  {expandable}
  detail={findings}
  {open}
  onOpenChange={() => disclosure.set(!open)}
  trailing={actionable ? connectActions : undefined}
>
  <PartActivity {activity} {shimmer} />
</ChainStep>
