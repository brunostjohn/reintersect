<script lang="ts">
  import type { PartByType } from "$lib/components/agents/parts/types";
  import { connectionTargetOf } from "@reintersect/background-jobs/ai/clientTools";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { getConnectionActivity } from "$lib/components/agents/integrations/connectionActivity";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import {
    internalToolkitSlug,
    presentToolkitSummary,
    toolkitQueryKey,
  } from "$lib/components/connections";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { ConnectionsRPCClient, eq } from "$lib/effect";

  interface Props {
    part: PartByType<"tool-createConnection">;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const installed = useIntegrationInstalledApps();

  const connection = $derived(
    part.state === "input-streaming" || part.input === undefined
      ? undefined
      : connectionTargetOf(part.input),
  );
  const toolkitSlug = $derived(connection?.kind === "app" ? connection.toolkitSlug : "");
  const connectorName = $derived(
    connection?.kind === "mcp" ? installed?.connectorNameOf(connection.connectorId) : undefined,
  );

  const toolkitQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: toolkitQueryKey(toolkitSlug),
      enabled: toolkitSlug !== "",
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client
          .GetToolkit({ slug: internalToolkitSlug(toolkitSlug) })
          .pipe(Effect.map(presentToolkitSummary));
      }),
    }),
  );
  const target = $derived(
    connectorName === undefined ? toolkitQuery.data : { slug: "", name: connectorName },
  );
  const activity = $derived(getConnectionActivity(part, target));
</script>

<PartActivity {activity} {shimmer} />
