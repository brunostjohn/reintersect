<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import CallActionButton from "$lib/components/calls/CallActionButton.svelte";
  import { useCallIntent } from "$lib/components/calls/callIntent.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import DecideActionButton from "$lib/components/teams/postView/DecideActionButton.svelte";
  import DecisionBlock from "$lib/components/teams/postView/DecisionBlock.svelte";
  import ExecuteActionButton from "$lib/components/teams/postView/ExecuteActionButton.svelte";
  import ExecuteConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { providePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import ResolveConversationDialog from "$lib/components/teams/postView/ResolveConversationDialog.svelte";
  import UpdateDecisionDialog from "$lib/components/teams/UpdateDecisionDialog.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    compact?: boolean;
  }

  const { post, teamSlug, compact = false }: Props = $props();

  const circleWritable = useCircleWritable();
  const decisions = providePostDecisionState(
    () => post,
    () => circleWritable.current,
  );
  const executeIntent = useExecuteIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    source: "actions_bar",
    onOpenDialog: () => (executeOpen = true),
  }));
  const callIntent = useCallIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug,
    source: "actions_bar",
  }));

  let resolveOpen = $state(false);
  let resolveMounted = $state(false);
  let updateOpen = $state(false);
  let executeOpen = $state(false);

  const inCircle = $derived(!isUnpromotedAppConversation(post));
  const decideLabel = $derived(
    decisions.decided ? m.circles_post_actions_update_decision() : m.circles_resolve_action(),
  );
  const callLabel = $derived(
    callIntent.joinTarget === undefined ? m.circle_chat_pane_action_call() : m.calls_recap_join(),
  );
  const circle = $derived(post.team ? { emoji: post.team.emoji, name: post.team.name } : null);
  const runStatus = $derived(
    !compact &&
      inCircle &&
      !decisions.decided &&
      !decisions.loading &&
      decisions.latestRun !== null,
  );
  const variant = $derived(compact ? "compact" : "default");

  const openResolve = () => {
    if (decisions.loading) return;

    if (decisions.decided) {
      updateOpen = true;
      return;
    }

    resolveMounted = true;
    resolveOpen = true;
  };

  const updateDecision = (resolutionNote?: JSONContent) =>
    decisions.resolve({ mode: "resolve", resolutionNote }, "update_dialog");
</script>

<div
  class={cn(
    "flex items-center animate-in fade-in-0 duration-150 motion-reduce:animate-none [&:not(:has(*))]:hidden",
    compact ? "shrink-0 gap-0.5" : "min-w-0 flex-wrap gap-1.5",
  )}
  data-circle-pane-actions={compact ? "compact" : "row"}
>
  {#if inCircle}
    <DecideActionButton
      onResolve={openResolve}
      {variant}
      label={compact ? undefined : decideLabel}
    />
  {/if}
  {#if inCircle && executeIntent.enabled}
    <ExecuteActionButton
      intent={executeIntent}
      {variant}
      label={compact ? undefined : m.circles_execute_action()}
    />
  {/if}
  {#if circleWritable.current}
    <CallActionButton intent={callIntent} {variant} label={compact ? undefined : callLabel} />
  {/if}
</div>

{#if runStatus}
  <DecisionBlock {post} />
{/if}

{#if resolveMounted}
  <ResolveConversationDialog
    bind:open={resolveOpen}
    postId={post.id}
    teamId={post.teamId}
    isUpdate={decisions.decided}
  />
{/if}

{#if updateOpen}
  <UpdateDecisionDialog bind:open={updateOpen} onConfirm={updateDecision} />
{/if}

{#if executeOpen}
  <ExecuteConversationDialog
    bind:open={executeOpen}
    postId={post.id}
    teamId={post.teamId}
    {circle}
    source="actions_bar"
  />
{/if}
