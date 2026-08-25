<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceIntegrations } from "$lib/components/ui/settings/parts/organisation/integrations";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Integrations | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <WorkspaceIntegrations /> </AdminOnlyWorkspaceSettings>
