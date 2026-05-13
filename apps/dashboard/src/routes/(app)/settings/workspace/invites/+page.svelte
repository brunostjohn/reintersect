<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { Invites } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace Invites | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <Invites /> </AdminOnlyWorkspaceSettings>
