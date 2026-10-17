<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { cn } from "@reintersect/ui/utils";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    provider: ModelProvider;
    class?: string;
    textOnly?: boolean;
  }

  const { provider, class: className, textOnly = false }: Props = $props();

  const displayName = $derived(providerDisplayName(provider));
</script>

{#if textOnly}
  {displayName}
{:else}
  <span class={cn("text-sm font-medium", className)}>{displayName}</span>
{/if}
