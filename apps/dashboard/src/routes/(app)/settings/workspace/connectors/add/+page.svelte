<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { BrowseConnections } from "$lib/components/ui/settings/parts/connections";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Browse apps | Connectors | Workspace | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings>
  <BrowseConnections connectionScope="workspace" />
</AdminOnlyWorkspaceSettings>
