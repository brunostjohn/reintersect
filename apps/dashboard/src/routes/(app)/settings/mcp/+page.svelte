<script lang="ts">
  import { Mcp } from "$lib/components/ui/settings/parts/mcp";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "MCP | Settings | Reintersect";
  });
</script>

<Mcp />
