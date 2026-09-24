<script lang="ts">
  import type { PageProps } from "./$types";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceIntegrationPage } from "$lib/components/ui/settings/parts/organisation/integrations";
  import { workspaceIntegrationFor } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    const { title } = workspaceIntegrationFor(data.provider);

    titleStore.title = `${title} | Integrations | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <WorkspaceIntegrationPage provider={data.provider} />
</AdminOnlyWorkspaceSettings>
