<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceAgentsOverview } from "$lib/components/ui/settings/parts/agents";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `${agentNoun.titlePlural} | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <WorkspaceAgentsOverview />
</AdminOnlyWorkspaceSettings>
