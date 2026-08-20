<script lang="ts">
  import type { PartProps } from "./types";
  import { untrack } from "svelte";
  import { AgentMarkdown } from "$lib/components/agents/mdx";

  const { part, chat, renderedFrom }: PartProps<"text"> = $props();

  const animation = untrack(() => ({
    animateOnMount: renderedFrom !== "zero" && chat.status === "streaming",
    type: "fade" as const,
    enabled: renderedFrom !== "zero",
  }));
</script>

<AgentMarkdown content={part.text} {animation} />
