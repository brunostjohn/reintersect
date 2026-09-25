<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceAgentsMemory } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useMemoryExtrasRedirect, useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
  const extras = useMemoryExtrasRedirect(() => "/settings/workspace/agents");

  useTitle((titleStore) => {
    titleStore.title = m.settings_agents_workspace_memory_page_title({
      nounTitlePlural: agentNoun.titlePlural,
    });
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title={m.common_labels_memory()}
    description={m.settings_agents_workspace_memory_description({ nounPlural: agentNoun.lowerPlural })}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    {#if extras.current}
      <WorkspaceAgentsMemory />
    {/if}
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
