<script lang="ts">
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import DecisionBlockView from "./DecisionBlockView.svelte";

  const decisions = usePostDecisionState();
</script>

<DecisionBlockView {decisions} />
