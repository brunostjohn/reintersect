<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import { provideConversationDisclosure } from "$lib/components/agents/disclosure";
  import ChainSegmentRow from "./ChainSegmentRow.svelte";

  interface Props {
    conversationId: string;
    core: ConversationCore;
    turn: TurnView;
    row: AgentSegmentEventRow;
    visible?: boolean;
  }

  const { conversationId, core, turn, row, visible = true }: Props = $props();

  provideConversationDisclosure(() => conversationId);
</script>

{#if visible}
  <ChainSegmentRow {core} {turn} {row} />
{/if}
