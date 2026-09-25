<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { getBranchContext } from "#lib/components/ai-elements/branch/branch-context.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import type { Snippet } from "svelte";

  interface Props {
    class?: string;
    children?: Snippet;
    [key: string]: any;
  }

  let { class: className, children, ...restProps }: Props = $props();

  const branchContext = getBranchContext();

  let isDisabled = $derived(branchContext.totalBranches <= 1);
</script>

<Button
  aria-label={m.ui_branch_previous()}
  class={cn(
		"text-muted-foreground size-7 shrink-0 rounded-full transition-colors",
		"hover:bg-accent hover:text-foreground",
		"disabled:pointer-events-none disabled:opacity-50",
		className
	)}
  disabled={isDisabled}
  onclick={branchContext.goToPrevious}
  size="icon"
  type="button"
  variant="ghost"
  {...restProps}
>
  {#if children}
    {@render children()}
  {:else}
    <!-- ChevronLeftIcon equivalent - using SVG -->
    <svg
      aria-hidden="true"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  {/if}
</Button>
