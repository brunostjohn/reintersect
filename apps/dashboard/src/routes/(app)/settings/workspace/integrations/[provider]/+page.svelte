<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceIntegrationPage } from "$lib/components/ui/settings/parts/organisation/integrations";
  import { workspaceIntegrationFor } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    const { title } = workspaceIntegrationFor(data.provider);

    titleStore.title = m.settings_workspace_integration_page_title({ providerLabel: title });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <WorkspaceIntegrationPage provider={data.provider} />
</AdminOnlyWorkspaceSettings>
