<script lang="ts">
  import type { ItemDetailScope } from "./itemDetail";
  import type { ReasoningRunItem } from "./reasoningGroups";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { provideItemDetailScope } from "./itemDetail";
  import Reasoning from "./Reasoning.svelte";
  import ReasoningGroupActivity from "./ReasoningGroupActivity.svelte";

  interface Props {
    scope: ItemDetailScope;
    variant: "run" | "group";
    parts: ReasoningRunItem["parts"];
    shimmer?: boolean;
    conversationId?: string;
    visible?: boolean;
  }

  const {
    scope,
    variant,
    parts,
    shimmer = false,
    conversationId,
    visible = true,
  }: Props = $props();

  provideItemDetailScope(() => scope);
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => "message-1:chain");
</script>

{#if visible}
  {#if variant === "group"}
    <ReasoningGroupActivity {parts} isLast {shimmer} disclosureKey="thought" />
  {:else}
    <Reasoning {parts} isLast {shimmer} disclosureKey="thought" />
  {/if}
{/if}
