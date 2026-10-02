<script lang="ts">
  import type { CodingToolPart } from "$lib/components/agents/parts/codingActivity";
  import CodingToolActivity from "$lib/components/agents/parts/CodingToolActivity.svelte";
  import { provideConversationDisclosure, provideDisclosureScope } from "./disclosureStore.svelte";

  interface Props {
    conversationId: string;
    part: CodingToolPart;
    visible?: boolean;
  }

  const { conversationId, part, visible = true }: Props = $props();

  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => "message-1:chain-0");
</script>

{#if visible}
  <CodingToolActivity {part} partIndex={0} isLast shimmer={false} disclosureKey={part.toolCallId} />
{/if}
