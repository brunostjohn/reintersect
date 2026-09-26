<script lang="ts">
  import { useDecisionPermalink } from "./decisionPermalink.svelte";

  interface Props {
    hasDecision: () => boolean;
  }

  const { hasDecision }: Props = $props();

  const decisionPermalink = useDecisionPermalink(() => hasDecision());
</script>

<div data-testid="decision" {@attach decisionPermalink.scroll}></div>
