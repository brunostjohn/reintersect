<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceIntegrationsDirectory } from "$lib/components/ui/settings/parts/organisation/integrations";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_integrations_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings> <WorkspaceIntegrationsDirectory /> </AdminOnlyWorkspaceSettings>
