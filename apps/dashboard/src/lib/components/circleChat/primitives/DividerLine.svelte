<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { DIVIDER_RULE_CLASS } from "./divider";

  interface Props {
    rule?: boolean;
    gutter?: boolean;
    ruleClass?: string;
    class?: string;
    children: Snippet;
    [attribute: `data-${string}`]: string | undefined;
  }

  const {
    rule = true,
    gutter = true,
    ruleClass,
    class: className,
    children,
    ...attributes
  }: Props = $props();
</script>

<div class={cn("flex items-center gap-3 px-4 pb-1 pt-4", className)} {...attributes}>
  {#if gutter}
    <span class="w-8 shrink-0" aria-hidden="true"></span>
  {/if}

  <div class="flex h-5 min-w-0 flex-1 items-center gap-1.5 text-xs leading-4">
    {@render children()}

    {#if rule}
      <span aria-hidden="true" class={cn(DIVIDER_RULE_CLASS, ruleClass)}></span>
    {/if}
  </div>
</div>
