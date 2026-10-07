<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
  import MainAgentMessage from "$lib/components/agents/harness/MainAgentMessage.svelte";
  import { provideCodeBlockKeys } from "$lib/components/agents/parts/AgentCodeBlock.svelte";
  import Text from "$lib/components/agents/parts/Text.svelte";
  import { provideSegmentContexts, SEGMENT_ROW_CLASS } from "./segmentRow.svelte";

  interface Props {
    core: ConversationListCore;
    turn: TurnView;
    row: AgentSegmentEventRow;
  }

  const { core, turn, row }: Props = $props();

  const segment = $derived(row.assistantSegment);
  const part = $derived(segment.part?.type === "text" ? segment.part : undefined);
  const fromMainAgent = $derived(isMainAgentMessagePart(part));

  provideSegmentContexts(() => ({ conversationId: core.conversationId, turn, segment }));
  provideCodeBlockKeys();
</script>

<div class={SEGMENT_ROW_CLASS}>
  {#if part !== undefined && fromMainAgent}
    <MainAgentMessage text={part.text} />
  {:else if part !== undefined}
    <Text {part} {turn} />
  {/if}
</div>
