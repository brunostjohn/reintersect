<script lang="ts">
  import type { PageProps } from "./$types";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { McpServerPage } from "$lib/components/ui/settings/parts/organisation/integrations";

  const { data }: PageProps = $props();
</script>

<AdminOnlyWorkspaceSettings>
  <McpServerPage connectorId={data.connectorId} />
</AdminOnlyWorkspaceSettings>
