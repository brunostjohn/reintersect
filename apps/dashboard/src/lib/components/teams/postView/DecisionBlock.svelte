<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { DecisionPost } from "./types";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import DecisionBlockView from "./DecisionBlockView.svelte";
  import { asDecisionRunRecord, asPublishedDecisionRecord } from "./types";

  interface Props {
    post: DecisionPost;
  }

  const { post }: Props = $props();

  const decisions = usePostDecisionState();
  const decision = $derived(asPublishedDecisionRecord(post.currentDecision));
  const latestRun = $derived(asDecisionRunRecord(post.latestDecisionRun));
  const isPending = $derived(decisions.pending);
  const isFailed = $derived(decisions.failed);

  const handleDecide = (resolutionNote: JSONContent | null = null) =>
    decisions.resolve(null, resolutionNote);
</script>

<DecisionBlockView
  {decision}
  {latestRun}
  {isPending}
  {isFailed}
  decisionsEnabled={decisions.enabled}
  removing={decisions.removing}
  onResolve={handleDecide}
  onRemove={(target) => decisions.remove(target)}
/>
