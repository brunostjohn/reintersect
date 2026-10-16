<script lang="ts">
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import { connectionTargetOf } from "@reintersect/background-jobs/ai/clientTools";
  import AppConnectionTool from "./AppConnectionTool.svelte";
  import McpConnectionTool from "./McpConnectionTool.svelte";

  const props: ClientToolProps<"createConnection"> = $props();

  const target = $derived(connectionTargetOf(props.input));
</script>

{#if target.kind === "mcp"}
  <McpConnectionTool {...props} connectorId={target.connectorId} requiredScope={target.scope} />
{:else}
  <AppConnectionTool {...props} toolkitSlug={target.toolkitSlug} />
{/if}
