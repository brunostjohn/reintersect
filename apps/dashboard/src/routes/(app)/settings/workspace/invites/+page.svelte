<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { Invites } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_invites_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings> <Invites /> </AdminOnlyWorkspaceSettings>
