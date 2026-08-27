<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import AgentMessageReactions from "$lib/components/agents/messages/AgentMessageReactions.svelte";

  type Props = ComponentProps<typeof AgentMessageReactions>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <AgentMessageReactions {...props} />
</Tooltip.Provider>
