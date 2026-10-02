<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import AgentCodeBlock, { provideCodeBlockKeys } from "./AgentCodeBlock.svelte";

  interface Props extends ComponentProps<typeof AgentCodeBlock> {
    conversationId?: string;
    visible?: boolean;
    copies?: number;
    keyed?: boolean;
  }

  const { conversationId, visible = true, copies = 1, keyed = true, ...block }: Props = $props();

  setIsPhoneContext();
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => "message-1:text-0");

  if (untrack(() => keyed)) provideCodeBlockKeys();

  const blocks = $derived(Array.from({ length: copies }, (_, index) => index));
</script>

<Tooltip.Provider delayDuration={0}>
  {#if visible}
    {#each blocks as copy (copy)}
      <AgentCodeBlock {...block} />
    {/each}
  {/if}
</Tooltip.Provider>
