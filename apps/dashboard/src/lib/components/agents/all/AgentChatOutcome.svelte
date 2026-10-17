<script lang="ts">
  import type { AgentConversationRow } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { agentOutcome } from "./agentOutcome";
  import { outcomeLine } from "./outcomeLine";

  interface Props {
    conversation: AgentConversationRow;
    waiting: boolean;
    generating: boolean;
    class?: string;
  }

  const { conversation, waiting, generating, class: className }: Props = $props();

  const outcome = $derived(
    agentOutcome({
      conversation: {
        ...conversationTurnState(conversation),
        codingSandbox: conversation.codingSandbox,
        summaries: conversation.summaries,
      },
      waiting,
      generating,
    }),
  );
</script>

<div class={cn("flex min-w-0 items-start gap-1", className)}>
  <p
    class="min-w-0 text-[13px] leading-5 text-muted-foreground line-clamp-2 [overflow-wrap:anywhere] @[36rem]/agent-row:line-clamp-1"
    data-agent-outcome={outcome.kind}
  >
    {outcomeLine(outcome)}
  </p>
  {#if outcome.kind === "pullRequest" && outcome.url}
    <a
      href={outcome.url}
      target="_blank"
      rel="noreferrer"
      aria-label={m.agents_all_outcome_open_pr()}
      class="relative z-10 -my-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:size-8 [@media(pointer:coarse)]:-my-1.5"
    >
      <ArrowUpRight class="size-3.5" aria-hidden="true" />
    </a>
  {/if}
</div>
