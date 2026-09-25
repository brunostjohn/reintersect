<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceConnectors } from "$lib/components/ui/settings/parts/organisation/connectors";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_workspace_connectors_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <WorkspaceConnectors />
</AdminOnlyWorkspaceSettings>
