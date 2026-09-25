<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { AgentsOverview } from "$lib/components/ui/settings/parts/agents";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const { data }: PageProps = $props();

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_page_title({ nounTitlePlural: agentNoun.titlePlural });
  });
</script>

<AgentsOverview />
