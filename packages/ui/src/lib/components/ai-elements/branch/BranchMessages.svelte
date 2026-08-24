<script lang="ts">
  import { cn } from "#lib/utils.js";
  import { getBranchContext } from "#lib/components/ai-elements/branch/branch-context.js";
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet[];
    class?: string;
    [key: string]: any;
  }

  let { children, class: className, ...restProps }: Props = $props();

  const branchContext = getBranchContext();

  // Update branches when children change
  $effect(() => {
    if (branchContext.branches.length !== children.length) {
      branchContext.setBranches(children);
    }
  });
</script>

{#each children as branch, index (index)}
  <div
    class={cn(
			"grid gap-2 overflow-hidden [&>div]:pb-0",
			index === branchContext.currentBranch ? "block" : "hidden"
		)}
    {...restProps}
  >
    {@render branch()}
  </div>
{/each}
