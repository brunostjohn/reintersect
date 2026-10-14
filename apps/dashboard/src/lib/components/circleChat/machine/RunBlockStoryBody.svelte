<script lang="ts">
  import type { AgentBlockBodyProps } from "@reintersect/tiptap-svelte";
  import AgentReplyRunBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte";

  const { id }: AgentBlockBodyProps = $props();
</script>

<AgentReplyRunBlock {id} live={false} />
