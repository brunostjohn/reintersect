<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceRepositories } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Repositories | ${agentNoun.titlePlural} | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title="Repositories"
    description={`Every GitHub repository ${agentNoun.lowerPlural} in this workspace can work in.`}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    <WorkspaceRepositories />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
