<script lang="ts">
  import type { ComponentProps } from "svelte";
  import ConnectionsList from "./ConnectionsList.svelte";
  import ConnectionsListPlayground from "./ConnectionsListPlayground.svelte";

  interface Props {
    mcpConnections: ComponentProps<typeof ConnectionsListPlayground>["mcpConnections"];
  }

  const { mcpConnections }: Props = $props();
</script>

<ConnectionsListPlayground composio={[]} {mcpConnections}>
  <ConnectionsList />
</ConnectionsListPlayground>
