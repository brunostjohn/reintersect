<script lang="ts">
  import type { RunCard } from "$lib/components/circleChat/types";
  import { AgentBlockNode } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    run: RunCard;
    class?: string;
  }

  const { run, class: className }: Props = $props();
</script>

<div class={cn("min-w-0 max-w-xl", className)} data-chat-run={run.runId}>
  <AgentBlockNode kind="run" id={run.runId} />
</div>
