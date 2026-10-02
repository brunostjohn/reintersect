<script lang="ts">
  import type { TurnView } from "$lib/components/agents/turns";
  import type { PartByType } from "./types";
  import { untrack } from "svelte";
  import { AgentMarkdown } from "$lib/components/agents/mdx";

  interface Props {
    part: PartByType<"text">;
    turn: Pick<TurnView, "streaming">;
  }

  const { part, turn }: Props = $props();

  const streaming = $derived(turn.streaming && part.state === "streaming");
  const animation = untrack(() => ({
    animateOnMount: streaming,
    type: "fade" as const,
    enabled: turn.streaming,
  }));
</script>

<AgentMarkdown content={part.text} {animation} {streaming} />
