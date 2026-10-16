<script lang="ts">
  import type { PageProps } from "./$types";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { InstalledAppPage } from "$lib/components/ui/settings/parts/organisation/integrations";

  const { data }: PageProps = $props();
</script>

<AdminOnlyWorkspaceSettings>
  <InstalledAppPage installId={data.installId} />
</AdminOnlyWorkspaceSettings>
