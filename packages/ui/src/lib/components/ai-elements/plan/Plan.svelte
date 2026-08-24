<script lang="ts">
  import { Collapsible } from "#lib/components/ui/collapsible/index.js";
  import { Card } from "#lib/components/ui/card/index.js";
  import { cn } from "#lib/utils.js";
  import { setPlanContext } from "#lib/components/ai-elements/plan/plan-context.svelte.js";
  import type { PlanProps } from "#lib/components/ai-elements/plan/types.js";

  let { class: className, isStreaming = false, children, ...restProps }: PlanProps = $props();

  setPlanContext({
    get isStreaming() {
      return isStreaming;
    },
  });
</script>

<Collapsible data-slot="plan" {...restProps}>
  <Card class={cn("shadow-none", className)}> {@render children?.()} </Card>
</Collapsible>
