<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import * as ButtonGroup from "#lib/components/ui/button-group/index.js";
  import { cn } from "#lib/utils.js";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { getMessageBranchContext } from "#lib/components/ai-elements/message/context/message-context.svelte.js";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    children?: Snippet;
  }

  let { class: className, children, ...restProps }: Props = $props();

  const branchContext = getMessageBranchContext();
</script>

<ButtonGroup.Text
  class={cn("text-muted-foreground border-none bg-transparent shadow-none", className)}
  {...restProps}
>
  {#if children}
    {@render children()}
  {:else}
    {m.common_counts_position({
      current: branchContext.currentBranch + 1,
      total: branchContext.totalBranches,
    })}
  {/if}
</ButtonGroup.Text>
