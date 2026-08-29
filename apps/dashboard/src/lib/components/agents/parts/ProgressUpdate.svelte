<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ProgressUpdatePart } from "$lib/components/agents/messages/executeParts";
  import { untrack } from "svelte";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { progressUpdateText } from "$lib/components/agents/messages/executeParts";
  import { testIdProps } from "$lib/utils";

  interface Props {
    part: ProgressUpdatePart;
    chat: Chat<AgentUIMessage>;
    renderedFrom: "chat" | "zero";
  }

  const { part, chat, renderedFrom }: Props = $props();

  const animation = untrack(() => ({
    animateOnMount: renderedFrom !== "zero" && chat.status === "streaming",
    type: "fade" as const,
    enabled: renderedFrom !== "zero",
  }));
</script>

<div {...testIdProps("agentProgressUpdate")}>
  <AgentMarkdown content={progressUpdateText(part)} {animation} />
</div>
