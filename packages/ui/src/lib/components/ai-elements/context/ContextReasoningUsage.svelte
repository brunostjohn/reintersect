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

  let reasoningTokens = $derived.by(() => context.usage?.reasoningTokens ?? 0);

  let reasoningCostText = $derived.by(() => {
    if (!(reasoningTokens && context.modelId)) return undefined;

    const reasoningCost = estimateCost({
      modelId: context.modelId,
      usage: { reasoningTokens },
    }).totalUSD;

    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(reasoningCost);
  });
</script>

{#if children}
  {@render children()}
{:else if reasoningTokens}
  <div class={cn("flex items-center justify-between text-xs", className)} {...props}>
    <span class="text-muted-foreground">{m.ui_context_reasoning()}</span>
    <TokensWithCost tokens={reasoningTokens} costText={reasoningCostText} />
  </div>
{/if}
