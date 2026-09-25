<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceRepositories } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_workspace_repositories_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title={m.common_labels_repositories()}
    description={m.settings_agents_workspace_repositories_description({ nounPlural: agentNoun.lowerPlural })}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    <WorkspaceRepositories />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
