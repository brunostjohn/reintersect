<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { AgentsAllPage } from "$lib/components/agents/all";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.agents_all_page_title({ nounTitlePlural: agentNoun.titlePlural });
  });
</script>

<AgentsAllPage />
