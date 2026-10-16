<script lang="ts">
  import type { IntegrationRequestView } from "./types";
  import { ToolApproval } from "$lib/components/agents/approvals";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import McpConnectRequest from "./McpConnectRequest.svelte";
  import McpInputRequest from "./McpInputRequest.svelte";

  interface Props {
    integration: IntegrationRequestView;
  }

  const { integration }: Props = $props();

  const apps = useIntegrationInstalledApps();
</script>

{#if integration.approvalRequest}
  <ToolApproval
    request={integration.approvalRequest}
    row={integration.row}
    status={integration.approval?.status ?? "pending"}
    nowMs={integration.nowMs}
    app={integration.approvalApp}
    attribution={apps?.attributionOf(integration.approvalRequest.appId)}
  />
{:else if integration.inputRequest}
  {#key integration.inputRequest.requestId}
    <McpInputRequest
      request={integration.inputRequest}
      nowMs={integration.nowMs}
      connectorApp={integration.connectorApp}
    />
  {/key}
{:else if integration.connection}
  {#key integration.connection.connectorId}
    <McpConnectRequest connection={integration.connection} />
  {/key}
{/if}
