<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { AgentEnvironmentVariables } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_workspace_env_vars_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title={m.common_labels_environment_variables()}
    description={m.settings_agents_workspace_env_vars_description({ noun: agentNoun.lower })}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    <AgentEnvironmentVariables variableScope="workspace" />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
