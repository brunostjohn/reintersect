<script lang="ts">
  import { ConnectionsList } from "$lib/components/ui/settings/parts/connections";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentNoun } from "$lib/preferences";

  const AGENTS_HREF = "/settings/agents";

  const agentNoun = useAgentNoun();
</script>

<SettingsPageShell
  title="Connectors"
  description="Manage what your {agentNoun.lowerPlural} can access. Connected apps become available as tools during a conversation."
  back={{ href: AGENTS_HREF, label: agentNoun.titlePlural }}
>
  <ConnectionsList />
</SettingsPageShell>
