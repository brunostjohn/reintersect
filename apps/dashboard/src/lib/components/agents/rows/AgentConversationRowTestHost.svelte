<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import AgentConversationRow from "$lib/components/agents/rows/AgentConversationRow.svelte";

  type Props = ComponentProps<typeof AgentConversationRow>;

  const { conversation, previousConversation }: Props = $props();
</script>

<Tooltip.Provider>
  <AgentConversationRow {conversation} {previousConversation} />
</Tooltip.Provider>
