<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils.js";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import type { Snippet } from "svelte";
  import { getMessageBranchContext } from "#lib/components/ai-elements/message/context/message-context.svelte.js";

  type MessageButtonProps = Omit<ButtonProps, "children" | "type" | "href">;

  type Props = MessageButtonProps & {
    class?: string;
    children?: Snippet;
  };

  let { class: className, children, ...restProps }: Props = $props();

  const branchContext = getMessageBranchContext();

  const isDisabled = $derived(branchContext.totalBranches <= 1);
</script>

<Button
  aria-label={m.ui_branch_next()}
  disabled={isDisabled}
  onclick={() => branchContext.goToNext()}
  size="icon"
  type="button"
  variant="ghost"
  class={cn("size-7", className)}
  {...restProps}
>
  {#if children}
    {@render children()}
  {:else}
    <ChevronRight class="size-3.5" />
  {/if}
</Button>
