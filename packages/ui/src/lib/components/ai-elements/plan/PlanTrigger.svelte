<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { CollapsibleTrigger } from "#lib/components/ui/collapsible/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils.js";
  import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
  import type { PlanTriggerProps } from "#lib/components/ai-elements/plan/types.js";

  let { class: className, children, ...restProps }: PlanTriggerProps = $props();
</script>

<CollapsibleTrigger {...restProps}>
  <Button class={cn("size-8", className)} data-slot="plan-trigger" size="icon" variant="ghost">
    {#if children}
      {@render children()}
    {:else}
      <ChevronsUpDownIcon class="size-4" />
      <span class="sr-only">{m.ui_plan_toggle()}</span>
    {/if}
  </Button>
</CollapsibleTrigger>
