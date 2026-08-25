<script lang="ts">
  import { BrowseConnections } from "$lib/components/ui/settings/parts/agents/connections";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Browse apps | Connectors | ${agentNoun.titlePlural} | Settings | Reintersect`;
  });
</script>

<BrowseConnections />
