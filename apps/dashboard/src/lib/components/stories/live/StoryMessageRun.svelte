<script lang="ts">
  import type { StoryMessageRunProps } from "@reintersect/tiptap-svelte";
  import StoryAgentMessageRun from "./StoryAgentMessageRun.svelte";
  import StoryCircleMessageRun from "./StoryCircleMessageRun.svelte";
  import StoryDmMessageRun from "./StoryDmMessageRun.svelte";

  const { attrs }: StoryMessageRunProps = $props();

  const source = $derived(attrs.source);
</script>

{#if source.kind === "circle"}
  <StoryCircleMessageRun teamId={source.teamId} messageIds={attrs.messageIds} />
{:else if source.kind === "dm"}
  <StoryDmMessageRun memberIds={source.memberIds} messageIds={attrs.messageIds} />
{:else if source.kind === "agentChat"}
  <StoryAgentMessageRun conversationId={source.conversationId} messageIds={attrs.messageIds} />
{/if}
