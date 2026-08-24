<script lang="ts">
  import { cn } from "#lib/utils.js";
  import { Collapsible } from "#lib/components/ui/collapsible/index.js";
  import {
    ChainOfThoughtContext,
    setChainOfThoughtContext,
  } from "#lib/components/ai-elements/chain-of-thought/chain-of-thought-context.svelte.js";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  interface ChainOfThoughtProps extends HTMLAttributes<HTMLDivElement> {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children: Snippet;
    class?: string;
  }

  let {
    open = $bindable(undefined),
    defaultOpen = false,
    onOpenChange,
    children,
    class: className,
    ...restProps
  }: ChainOfThoughtProps = $props();

  // Create context instance with proper controllable state
  const context = new ChainOfThoughtContext({
    // svelte-ignore state_referenced_locally
    isOpen: open !== undefined ? open : defaultOpen,
    onOpenChange: (nextOpen) => onOpenChange?.(nextOpen),
  });

  // Handle controlled mode synchronization
  $effect(() => {
    if (open !== undefined) {
      context.isOpen = open;
    }
  });

  // Set the context for child components
  setChainOfThoughtContext(context);
</script>

<Collapsible open={context.isOpen} onOpenChange={context.setIsOpen}>
  <div class={cn("not-prose max-w-prose space-y-4", className)} {...restProps}>
    {@render children()}
  </div>
</Collapsible>
