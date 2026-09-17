<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { AgentMemoryPage } from "$lib/components/ui/settings/parts/memory";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentMemoryFeature, useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
  const memoryFeature = useAgentMemoryFeature();

  useTitle((titleStore) => {
    titleStore.title = `Memory | ${agentNoun.titlePlural} | Settings | Reintersect`;
  });

  $effect(() => {
    if (memoryFeature.current || !memoryFeature.resolved) return;

    void goto("/settings/agents", { replaceState: true, state: { ...page.state } });
  });
</script>

<SettingsPageShell
  title="Memory"
  description={`Your ${agentNoun.lowerPlural} keep a short summary of you and your work, and rewrite it as they learn more.`}
  back={{ href: "/settings/agents", label: agentNoun.titlePlural }}
>
  {#if memoryFeature.current}
    <AgentMemoryPage />
  {/if}
</SettingsPageShell>
