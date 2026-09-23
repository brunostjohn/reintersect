<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SearchResult } from "$lib/search/types";
  import { Command, cn } from "@reintersect/ui";

  interface Props {
    result: SearchResult;
    onSelect: (result: SearchResult) => void;
    disabled?: boolean;
    framed?: boolean;
    class?: string;
    leading: Snippet;
    title: Snippet;
    context?: Snippet;
    trailing?: Snippet;
  }

  const {
    result,
    onSelect,
    disabled = false,
    framed = true,
    class: className,
    leading,
    title,
    context,
    trailing,
    ...rest
  }: Props = $props();
</script>

<Command.Item
  {...rest}
  value={result.key}
  {disabled}
  data-result-kind={result.kind}
  onSelect={() => onSelect(result)}
  class={cn(
    "min-h-14 gap-3 rounded-lg px-3 py-2 aria-selected:bg-muted/50 aria-selected:text-primary",
    className,
  )}
>
  <span
    class={cn(
      "flex size-8 shrink-0 items-center justify-center overflow-hidden text-muted-foreground",
      framed && "rounded-md bg-muted/50 ring-1 ring-inset ring-card-foreground/10",
    )}
  >
    {@render leading()}
  </span>
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium leading-5 text-primary">{@render title()}</span>
    {#if context}
      <span class="truncate text-xs leading-4 text-muted-foreground">{@render context()}</span>
    {/if}
  </span>
  {@render trailing?.()}
</Command.Item>
