<script lang="ts">
  import type { DecisionPost } from "./types";
  import DecideAgainDialog from "$lib/components/teams/DecideAgainDialog.svelte";
  import { useStartPostDecision } from "$lib/hooks";
  import DecisionRunStatus from "./DecisionRunStatus.svelte";
  import PublishedDecision from "./PublishedDecision.svelte";
  import { useDecisionState } from "./useDecisionState.svelte";

  interface Props {
    post: DecisionPost;
  }

  const { post }: Props = $props();

  const startDecision = useStartPostDecision();
  const decisionState = useDecisionState(() => post);
  const decision = $derived(post.currentDecision);
  const isPending = $derived(decisionState.pending);
  const isFailed = $derived(decisionState.failed);

  let openDecideAgainDialog = $state(false);

  const handleDecide = () => {
    void startDecision({ postId: post.id, anchorReplyId: null });
  };

  const handleDecideAgain = () => {
    openDecideAgainDialog = false;
    handleDecide();
  };
</script>

<DecideAgainDialog bind:open={openDecideAgainDialog} onConfirm={handleDecideAgain} />

{#if decision}
  <PublishedDecision
    {post}
    {decision}
    {isPending}
    {isFailed}
    onRetry={handleDecide}
    onResolveAgain={() => (openDecideAgainDialog = true)}
  />
{:else}
  <DecisionRunStatus {post} {isPending} {isFailed} onRetry={handleDecide} />
{/if}
