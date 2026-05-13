<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { Members } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace Members | Settings | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings> <Members /> </AdminOnlyWorkspaceSettings>
