<script lang="ts">
  import type { DecisionPost } from "./types";
  import DecideAgainDialog from "$lib/components/teams/DecideAgainDialog.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import DecisionRunStatus from "./DecisionRunStatus.svelte";
  import PublishedDecision from "./PublishedDecision.svelte";

  interface Props {
    post: DecisionPost;
  }

  const { post }: Props = $props();

  const decisions = usePostDecisionState();
  const decision = $derived(post.currentDecision);
  const isPending = $derived(decisions.pending);
  const isFailed = $derived(decisions.failed);

  let openDecideAgainDialog = $state(false);

  const handleDecide = () => {
    void decisions.resolve();
  };

  const handleDecideAgain = () => {
    openDecideAgainDialog = false;
    handleDecide();
  };
</script>

{#if decisions.enabled}
  <DecideAgainDialog bind:open={openDecideAgainDialog} onConfirm={handleDecideAgain} />
{/if}

{#if decision}
  <PublishedDecision
    {post}
    {decision}
    {isPending}
    {isFailed}
    decisionsEnabled={decisions.enabled}
    onRetry={handleDecide}
    onResolveAgain={() => (openDecideAgainDialog = true)}
  />
{:else}
  <DecisionRunStatus
    {post}
    {isPending}
    {isFailed}
    decisionsEnabled={decisions.enabled}
    onRetry={handleDecide}
  />
{/if}
