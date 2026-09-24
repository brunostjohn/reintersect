<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceIntegrationsDirectory } from "$lib/components/ui/settings/parts/organisation/integrations";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Integrations | Workspace | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <WorkspaceIntegrationsDirectory /> </AdminOnlyWorkspaceSettings>
