<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ConnectionsList } from "$lib/components/ui/settings/parts/connections";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentNoun } from "$lib/preferences";

  const AGENTS_HREF = "/settings/agents";

  const agentNoun = useAgentNoun();
</script>

<SettingsPageShell
  title={m.common_labels_connectors()}
  description={m.settings_agents_connectors_description({ nounPlural: agentNoun.lowerPlural })}
  back={{ href: AGENTS_HREF, label: agentNoun.titlePlural }}
>
  <ConnectionsList />
</SettingsPageShell>
