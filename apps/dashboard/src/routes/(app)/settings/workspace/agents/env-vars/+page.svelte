<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { AgentEnvironmentVariables } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Environment variables | ${agentNoun.titlePlural} | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title="Environment variables"
    description={`Encrypted values every ${agentNoun.lower} in this workspace can use. They stay hidden after you save them.`}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    <AgentEnvironmentVariables variableScope="workspace" />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
