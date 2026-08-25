<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceConnectors } from "$lib/components/ui/settings/parts/organisation/connectors";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Connectors | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <WorkspaceConnectors /> </AdminOnlyWorkspaceSettings>
