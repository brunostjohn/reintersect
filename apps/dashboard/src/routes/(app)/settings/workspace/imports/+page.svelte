<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import SlackImportsSettings from "$lib/components/slackImport/settings/SlackImportsSettings.svelte";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_imports_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title={m.settings_imports_title()}
    description={m.settings_imports_description()}
  >
    <SlackImportsSettings />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
