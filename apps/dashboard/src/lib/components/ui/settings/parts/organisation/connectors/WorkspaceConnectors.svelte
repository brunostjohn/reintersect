<script lang="ts">
  import { ConnectionsList } from "$lib/components/ui/settings/parts/connections";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
</script>

<SettingsPageShell
  title="Connectors"
  description="Apps {agentNoun.lowerPlural} can use in any member's conversations."
  back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
>
  <ConnectionsList connectionScope="workspace" />
</SettingsPageShell>
