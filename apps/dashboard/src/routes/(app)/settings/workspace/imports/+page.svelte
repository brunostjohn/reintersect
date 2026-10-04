<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import ChatImportsSettings from "$lib/components/chatImport/settings/ChatImportsSettings.svelte";
  import { useImportProviders } from "$lib/components/chatImport/settings/useImportProviders.svelte";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useTitle } from "$lib/hooks";

  const providers = useImportProviders();

  const description = $derived(
    m.settings_imports_description({
      provider: Option.getOrElse(providers.only, () => "other"),
    }),
  );

  useTitle((titleStore) => {
    titleStore.title = m.settings_imports_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell title={m.settings_imports_title()} {description}>
    <ChatImportsSettings />
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
