<script lang="ts">
  import type { McpConnectionRequestView } from "./types";
  import { Option } from "effect";
  import { onMount, untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import McpConnectionCard from "$lib/components/agents/clientTools/createConnection/McpConnectionCard.svelte";
  import {
    mcpConnectHref,
    mcpConnectLandingOf,
    mcpConnectReturnPath,
    withoutMcpConnectParams,
  } from "$lib/components/apps/mcpConnect";

  interface Props {
    connection: McpConnectionRequestView;
  }

  const { connection }: Props = $props();

  const landing = untrack(() =>
    Option.getOrUndefined(mcpConnectLandingOf(page.url.searchParams, connection.connectorId)),
  );
  const failedLanding = landing?.kind === "failed" ? landing : undefined;

  const connector = $derived(
    connection.connectorName === undefined
      ? undefined
      : {
          name: connection.connectorName,
          appId: connection.app?.appId ?? null,
          iconAssetId: connection.app?.iconAssetId ?? null,
        },
  );
  const connectHref = $derived(
    mcpConnectHref({
      connectorId: connection.connectorId,
      scope: connection.requiredScope,
      returnTo: mcpConnectReturnPath(page.url),
    }),
  );

  onMount(() => {
    if (landing !== undefined) replaceState(withoutMcpConnectParams(page.url), page.state);
  });
</script>

<div class="bg-muted/40 rounded-xl p-1" data-mcp-connect-request>
  <McpConnectionCard
    {connector}
    purpose=""
    requiredScope={connection.requiredScope}
    landing={failedLanding}
    canConnect
    {connectHref}
  />
</div>
