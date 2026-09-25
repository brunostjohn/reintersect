<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { AgentConversationList } from "$lib/components/agents";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.agents_all_page_title({ nounTitlePlural: agentNoun.titlePlural });
  });
</script>

<div class="p-4 sm:p-6 lg:p-8 xl:p-16">
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 lg:gap-8">
    <h1 class="text-2xl font-semibold">{agentNoun.titlePlural}</h1>

    <AgentConversationList />
  </div>
</div>
