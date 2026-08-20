<script lang="ts">
  import { AgentConnections } from "$lib/components/ui/settings/parts/agents/connections";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Connections | ${agentNoun.titlePlural} | Settings | Reintersect`;
  });
</script>

<AgentConnections />
