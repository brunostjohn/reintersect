<script lang="ts">
  import * as HoverCard from "#lib/components/ui/hover-card/index.js";
  import {
    ContextClass,
    setContextValue,
    type ContextSchema,
  } from "#lib/components/ai-elements/context/context-context.svelte.js";

  interface Props extends ContextSchema {
    children?: import("svelte").Snippet;
    // HoverCard props
    closeDelay?: number;
    openDelay?: number;
    [key: string]: any;
  }

  let {
    usedTokens,
    maxTokens,
    usage,
    modelId,
    children,
    closeDelay = 0,
    openDelay = 0,
    ...props
  }: Props = $props();

  const contextInstance = new ContextClass({
    // svelte-ignore state_referenced_locally
    usedTokens,
    // svelte-ignore state_referenced_locally
    maxTokens,
    // svelte-ignore state_referenced_locally
    usage,
    // svelte-ignore state_referenced_locally
    modelId,
  });

  // Update context when props change
  $effect(() => {
    contextInstance.usedTokens = usedTokens;
    contextInstance.maxTokens = maxTokens;
    contextInstance.usage = usage;
    contextInstance.modelId = modelId;
  });

  setContextValue(contextInstance);
</script>

<HoverCard.Root {openDelay} {closeDelay} {...props}> {@render children?.()} </HoverCard.Root>
