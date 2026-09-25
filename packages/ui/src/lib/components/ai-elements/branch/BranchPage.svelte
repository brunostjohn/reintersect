<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { getBranchContext } from "#lib/components/ai-elements/branch/branch-context.js";

  interface Props {
    class?: string;
    [key: string]: any;
  }

  let { class: className, ...restProps }: Props = $props();

  const branchContext = getBranchContext();
</script>

<span
  class={cn("text-muted-foreground text-xs font-medium tabular-nums", className)}
  {...restProps}
>
  {m.common_counts_position({
      current: branchContext.currentBranch + 1,
      total: branchContext.totalBranches,
    })}
</span>
