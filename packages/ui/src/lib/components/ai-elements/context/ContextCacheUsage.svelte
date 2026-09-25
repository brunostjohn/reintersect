<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import {
    getContextValue,
    estimateCost,
  } from "#lib/components/ai-elements/context/context-context.svelte.js";
  import TokensWithCost from "#lib/components/ai-elements/context/TokensWithCost.svelte";

  interface Props {
    children?: import("svelte").Snippet;
    class?: string;
    [key: string]: any;
  }

  let { children, class: className, ...props }: Props = $props();

  let context = getContextValue();

  let cacheTokens = $derived.by(() => context.usage?.cachedInputTokens ?? 0);

  let cacheCostText = $derived.by(() => {
    if (!(cacheTokens && context.modelId)) return undefined;

    const cacheCost = estimateCost({
      modelId: context.modelId,
      usage: { cacheReads: cacheTokens, input: 0, output: 0 },
    }).totalUSD;

    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(cacheCost);
  });
</script>

{#if children}
  {@render children?.()}
{:else if cacheTokens}
  <div class={cn("flex items-center justify-between text-xs", className)} {...props}>
    <span class="text-muted-foreground">{m.ui_context_cache()}</span>
    <TokensWithCost tokens={cacheTokens} costText={cacheCostText} />
  </div>
{/if}
