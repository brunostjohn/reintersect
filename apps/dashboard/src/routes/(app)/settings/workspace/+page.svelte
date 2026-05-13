<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { General } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <General /> </AdminOnlyWorkspaceSettings>
