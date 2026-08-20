<script lang="ts">
  import { CardTitle } from "#lib/components/ui/card/index.js";
  import { Shimmer } from "#lib/components/ai-elements/shimmer/index.js";
  import { getPlanContext } from "#lib/components/ai-elements/plan/plan-context.svelte.js";
  import type { PlanTitleProps } from "#lib/components/ai-elements/plan/types.js";

  let { children, ...restProps }: PlanTitleProps = $props();

  const { isStreaming } = getPlanContext();
</script>

<CardTitle data-slot="plan-title" {...restProps}>
  <Shimmer active={isStreaming}>
    {#snippet children()}
      {@render children()}
    {/snippet}
  </Shimmer>
</CardTitle>
