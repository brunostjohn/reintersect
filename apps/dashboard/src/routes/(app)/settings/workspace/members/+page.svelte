<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { Members } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_members_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings> <Members /> </AdminOnlyWorkspaceSettings>
