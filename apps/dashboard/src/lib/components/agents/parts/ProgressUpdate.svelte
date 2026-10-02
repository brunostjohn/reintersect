<script lang="ts">
  import type { ProgressUpdatePart } from "$lib/components/agents/messages/executeParts";
  import type { TurnView } from "$lib/components/agents/turns";
  import { untrack } from "svelte";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { progressUpdateText } from "$lib/components/agents/messages/executeParts";
  import { testIdProps } from "$lib/utils";

  interface Props {
    part: ProgressUpdatePart;
    turn: Pick<TurnView, "streaming">;
  }

  const { part, turn }: Props = $props();

  const streaming = $derived(turn.streaming && part.state === "input-streaming");
  const animation = untrack(() => ({
    animateOnMount: streaming,
    type: "fade" as const,
    enabled: turn.streaming,
  }));
</script>

<div {...testIdProps("agentProgressUpdate")}>
  <AgentMarkdown content={progressUpdateText(part)} {animation} {streaming} />
</div>
