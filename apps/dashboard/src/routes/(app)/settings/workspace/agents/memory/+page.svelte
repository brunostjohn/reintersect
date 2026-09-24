<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspaceAgentsMemory } from "$lib/components/ui/settings/parts/agents";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useMemoryExtrasRedirect, useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
  const extras = useMemoryExtrasRedirect(() => "/settings/workspace/agents");

  useTitle((titleStore) => {
    titleStore.title = `Memory | ${agentNoun.titlePlural} | Workspace | Settings | Reintersect`;
  });
</script>

<AdminOnlyWorkspaceSettings>
  <SettingsPageShell
    title="Memory"
    description={`What ${agentNoun.lowerPlural} have learned here, and where they have been working.`}
    back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
  >
    {#if extras.current}
      <WorkspaceAgentsMemory />
    {/if}
  </SettingsPageShell>
</AdminOnlyWorkspaceSettings>
