<script lang="ts">
  import { cn } from "#lib/utils.js";
  import { Collapsible } from "#lib/components/ui/collapsible/index.js";
  import type { ToolPart } from "#lib/components/prompt-kit/tool/types.js";
  import type { Snippet } from "svelte";

  let {
    toolPart,
    defaultOpen = false,
    open = $bindable(defaultOpen),
    class: className,
    children,
  }: {
    toolPart: ToolPart;
    defaultOpen?: boolean;
    open?: boolean;
    class?: string;
    children: Snippet<[ToolPart]>;
  } = $props();
</script>

<Collapsible
  bind:open
  class={cn("border-border mt-3 overflow-hidden rounded-lg border", className)}
>
  {@render children(toolPart)}
</Collapsible>
