<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ConnectionsList } from "$lib/components/ui/settings/parts/connections";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useAgentNoun } from "$lib/preferences";

  const agentNoun = useAgentNoun();
</script>

<SettingsPageShell
  title={m.common_labels_connectors()}
  description={m.settings_workspace_connectors_description({
    nounLowerPlural: agentNoun.lowerPlural,
  })}
  back={{ href: "/settings/workspace/agents", label: agentNoun.titlePlural }}
>
  <ConnectionsList connectionScope="workspace" />
</SettingsPageShell>
