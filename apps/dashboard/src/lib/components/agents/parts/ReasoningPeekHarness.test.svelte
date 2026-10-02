<script lang="ts">
  import type { ReasoningRunItem } from "./reasoningGroups";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import Reasoning from "./Reasoning.svelte";

  interface Props {
    conversationId: string;
    parts: ReasoningRunItem["parts"];
    shimmer: boolean;
    visible?: boolean;
  }

  const { conversationId, parts, shimmer, visible = true }: Props = $props();

  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => "message-1:3");
</script>

{#if visible}
  <Reasoning {parts} isLast {shimmer} disclosureKey="reasoningRun-p4" />
{/if}
