<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { AgentEnvironmentVariables } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_env_vars_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<SettingsPageShell
  title={m.common_labels_environment_variables()}
  description={m.settings_agents_env_vars_description({ nounPlural: agentNoun.lowerPlural })}
  back={{ href: "/settings/agents", label: agentNoun.titlePlural }}
>
  <AgentEnvironmentVariables variableScope="personal" />
</SettingsPageShell>
