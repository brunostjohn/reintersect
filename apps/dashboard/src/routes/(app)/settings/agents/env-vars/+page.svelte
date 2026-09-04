<script lang="ts">
  import { AgentEnvironmentVariables } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Environment variables | ${agentNoun.titlePlural} | Settings | Reintersect`;
  });
</script>

<SettingsPageShell
  title="Environment variables"
  description={`Private values only your ${agentNoun.lowerPlural} can use. They stay hidden after you save them.`}
  back={{ href: "/settings/agents", label: agentNoun.titlePlural }}
>
  <AgentEnvironmentVariables variableScope="personal" />
</SettingsPageShell>
