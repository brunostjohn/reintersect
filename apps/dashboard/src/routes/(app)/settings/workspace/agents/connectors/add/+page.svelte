<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { BrowseConnections } from "$lib/components/ui/settings/parts/connections";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = `Browse apps | Connectors | ${agentNoun.titlePlural} | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <BrowseConnections connectionScope="workspace" />
</AdminOnlyWorkspaceSettings>
