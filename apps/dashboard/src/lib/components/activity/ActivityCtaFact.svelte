<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLLiAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends Omit<HTMLLiAttributes, "children"> {
    lead?: Snippet;
    children: Snippet;
  }

  const { lead, class: className, children, ...rest }: Props = $props();
</script>

<li {...rest} class={cn("flex min-w-0 items-center gap-1.5", className)}>
  {#if lead}
    <span class="flex shrink-0 items-center justify-center">{@render lead()}</span>
  {/if}
  <span class="min-w-0 truncate">{@render children()}</span>
</li>
