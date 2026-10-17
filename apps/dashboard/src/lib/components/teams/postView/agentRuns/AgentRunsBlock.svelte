<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Collapsible, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { untrack } from "svelte";
  import { isConversationGenerating } from "$lib/components/agents/model";
  import DeleteConversationDialog from "$lib/components/agents/rows/DeleteConversationDialog.svelte";
  import AgentMemoryScopeNote from "$lib/components/connect/AgentMemoryScopeNote.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";
  import AgentRunCard from "./AgentRunCard.svelte";
  import { useAgentRunsOpenState } from "./agentRunsOpenState.svelte";
  import { getLastTranscriptSummary, getRunPhase } from "./runPhase";

  /** Matches `collapsible-up` in the Tailwind theme; the contents outlive it so it can play. */
  const COLLAPSE_ANIMATION_MS = 250;

  /** A short list reads better open; longer ones stay folded until someone asks. */
  const ALWAYS_OPEN_BELOW = 3;

  interface Props {
    postId: string;
    teamId: string;
  }

  const { postId, teamId }: Props = $props();

  const agentNoun = useAgentNoun();

  const runsQuery = useZeroQuery(() => queries.ai.conversationsForPost({ postId, teamId }));
  const runs = $derived(runsQuery.current ?? []);
  const attention = $derived(
    runs.some((run) => {
      const turn = conversationTurnState(run);

      return (
        isConversationGenerating(turn) ||
        getRunPhase({ run: turn, summary: getLastTranscriptSummary(run), nowMs: Date.now() }) ===
          "awaiting"
      );
    }),
  );
  const openState = useAgentRunsOpenState(() => ({
    postId,
    autoOpen: attention || runs.length < ALWAYS_OPEN_BELOW,
  }));
  const heading = $derived(
    runs.length > 1 ? `${agentNoun.titlePlural} (${runs.length})` : agentNoun.titlePlural,
  );
  const runsActive = $derived(
    runs.some((run) => isConversationGenerating(conversationTurnState(run))),
  );

  let mounted = $state(untrack(() => openState.open));
  let lastOpen = $state(untrack(() => openState.open));
  let animating = $state(false);
  let animated = $state(false);
  let pendingDeleteId = $state<string | undefined>();
  let deleteDialogOpen = $state(false);

  $effect(() => {
    const isOpen = openState.open;

    if (isOpen === untrack(() => lastOpen)) return;

    lastOpen = isOpen;
    animated = true;
    animating = true;
    if (isOpen) mounted = true;

    const timer = setTimeout(() => {
      animating = false;
      if (!isOpen) mounted = false;
    }, COLLAPSE_ANIMATION_MS);

    return () => clearTimeout(timer);
  });

  const requestDelete = (conversationId: string) => {
    pendingDeleteId = conversationId;
    deleteDialogOpen = true;
  };
</script>

{#if runs.length > 0}
  <Collapsible.Root
    open={openState.open}
    onOpenChange={openState.toggle}
    class="group/runs @container -mt-2"
    data-runs-active={runsActive ? "" : undefined}
    {...testIdProps("agentRunsBlock")}
  >
    <Collapsible.Trigger
      class="flex cursor-pointer items-center gap-1.5 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Bot class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{heading}</span>
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform group-data-[state=open]/runs:rotate-180 motion-reduce:transition-none"
      />
    </Collapsible.Trigger>

    <Collapsible.Content
      class={cn(
        animated &&
          "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down",
        animating ? "overflow-hidden" : "overflow-visible",
      )}
    >
      {#if mounted}
        <div class="flex flex-col gap-1.5 pt-1">
          <AgentMemoryScopeNote {teamId} />
          {#each runs as run (run.id)}
            <AgentRunCard {run} {postId} {teamId} onDelete={requestDelete} />
          {/each}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{/if}

{#if pendingDeleteId}
  <DeleteConversationDialog conversationId={pendingDeleteId} bind:open={deleteDialogOpen} />
{/if}
