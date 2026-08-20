<script lang="ts">
  import type { PageProps } from "./$types";
  import { AgentsOverview } from "$lib/components/ui/settings/parts/agents";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const { data }: PageProps = $props();

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `${agentNoun.titlePlural} | Settings | Reintersect`;
  });
</script>

<AgentsOverview />
