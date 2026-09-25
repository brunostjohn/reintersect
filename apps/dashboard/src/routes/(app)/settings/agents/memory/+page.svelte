<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { AgentMemoryPage } from "$lib/components/ui/settings/parts/memory";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentMemoryFeature, useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
  const memoryFeature = useAgentMemoryFeature();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_memory_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });

  $effect(() => {
    if (memoryFeature.current || !memoryFeature.resolved) return;

    void goto("/settings/agents", { replaceState: true, state: { ...page.state } });
  });
</script>

<SettingsPageShell
  title={m.common_labels_memory()}
  description={m.settings_agents_memory_description({ nounPlural: agentNoun.lowerPlural })}
  back={{ href: "/settings/agents", label: agentNoun.titlePlural }}
>
  {#if memoryFeature.current}
    <AgentMemoryPage />
  {/if}
</SettingsPageShell>
