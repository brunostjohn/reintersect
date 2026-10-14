<script lang="ts">
  import type { AgentBlockBodyProps } from "@reintersect/tiptap-svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import DeleteConversationDialog from "$lib/components/agents/rows/DeleteConversationDialog.svelte";
  import AgentRunCard from "$lib/components/teams/postView/agentRuns/AgentRunCard.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";

  const STATE_ROW_CLASS =
    "flex min-w-0 items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-[13px] leading-5 text-muted-foreground";

  const { id, live }: AgentBlockBodyProps = $props();

  const agentNoun = useAgentNoun();
  const preview = useZeroQuery(() => queries.ai.executionPreview({ id }), { ttl: "1m" });

  const run = $derived(preview.current);
  const postId = $derived(run?.initiatedFromPostId ?? undefined);
  const teamId = $derived(run?.initiatedFromPost?.teamId);
  const fromDirectMessage = $derived(
    run !== undefined && run.initiatedFromDirectMessageId !== null,
  );
  const available = $derived(fromDirectMessage || (postId !== undefined && teamId !== undefined));
  const unavailable = $derived(preview.notFound || (preview.complete && !available));

  let deleteRequested = $state(false);
  let deleteDialogOpen = $state(false);

  const requestDelete = () => {
    deleteRequested = true;
    deleteDialogOpen = true;
  };
</script>

<div class="min-w-0">
  {#if run && available}
    <AgentRunCard {run} {postId} {teamId} {live} surface="reply" onDelete={requestDelete} />
  {:else if preview.error}
    <p class={STATE_ROW_CLASS}>
      <span class="flex size-7 shrink-0 items-center justify-center">
        <CircleAlert class="size-3.5" aria-hidden="true" />
      </span>
      <span class="min-w-0 truncate">{m.circles_agent_run_block_error()}</span>
    </p>
  {:else if unavailable}
    <p class={STATE_ROW_CLASS}>
      <span class="flex size-7 shrink-0 items-center justify-center">
        <Lock class="size-3.5" aria-hidden="true" />
      </span>
      <span class="min-w-0 truncate">
        {m.circles_agent_run_block_unavailable({ noun: agentNoun.lower })}
      </span>
    </p>
  {:else}
    <div
      role="status"
      aria-label={m.circles_agent_run_block_loading()}
      class="flex min-w-0 items-center gap-2 rounded-lg border border-border px-2.5 py-2"
    >
      <Skeleton class="size-7 shrink-0 rounded-full" />
      <Skeleton class="h-6 min-w-0 flex-1 rounded-md" />
      <Skeleton class="size-4 shrink-0 rounded-full" />
      <Skeleton class="h-3 w-12 shrink-0" />
      <Skeleton class="size-6 shrink-0 rounded-md" />
    </div>
  {/if}
</div>

{#if deleteRequested}
  <DeleteConversationDialog conversationId={id} bind:open={deleteDialogOpen} />
{/if}
