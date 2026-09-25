<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { BrowseConnections } from "$lib/components/ui/settings/parts/connections";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_workspace_connectors_add_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <BrowseConnections connectionScope="workspace" />
</AdminOnlyWorkspaceSettings>
