<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import AgentChatRow from "./AgentChatRow.svelte";

  type Props = ComponentProps<typeof AgentChatRow>;

  const { conversation, previousConversation, now }: Props = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <AgentChatRow {conversation} {previousConversation} {now} />
</Tooltip.Provider>
