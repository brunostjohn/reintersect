<script lang="ts">
  import type { ActivityTarget, HeaderSlots } from "./types";
  import LabAgentHost from "./LabAgentHost.svelte";
  import LabConversationHost from "./LabConversationHost.svelte";
  import LabDmHost from "./LabDmHost.svelte";
  import LabRecapHost from "./LabRecapHost.svelte";

  interface Props {
    target: ActivityTarget;
    title: string;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
    onclose: () => void;
  }

  const { target, title, autofocus, focusRequest, slots, onclose }: Props = $props();
</script>

{#if target.kind === "conversation"}
  <LabConversationHost
    spec={target.spec}
    messageId={target.messageId}
    {autofocus}
    {focusRequest}
    {slots}
    {onclose}
  />
{:else if target.kind === "dm"}
  <LabDmHost
    partner={target.partner}
    messages={target.messages}
    messageId={target.messageId}
    {autofocus}
    {focusRequest}
    {slots}
  />
{:else if target.kind === "agent"}
  <LabAgentHost transcript={target.transcript} {title} {autofocus} {focusRequest} {slots} />
{:else if target.kind === "recap"}
  <LabRecapHost {slots} />
{/if}
