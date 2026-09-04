<script lang="ts" module>
  import { cn, type WithoutChildren } from "#lib/utils.js";
  import type { Snippet } from "svelte";
  import type { ScrollArea as ScrollAreaPrimitive } from "bits-ui";

  export interface QueueListProps extends WithoutChildren<ScrollAreaPrimitive.RootProps> {
    children?: Snippet;
    contentClass?: string;
    orientation?: "vertical" | "horizontal" | "both" | undefined;
    scrollbarXClasses?: string | undefined;
    scrollbarYClasses?: string | undefined;
  }
</script>

<script lang="ts">
  import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";

  let {
    class: className,
    contentClass,
    children,
    ref = $bindable(null),
    ...restProps
  }: QueueListProps = $props();
</script>

<ScrollArea bind:ref class={cn("mt-2 -mb-1", className)} {...restProps}>
  <div class={cn("max-h-40 pr-4", contentClass)}>
    <ul>
      {@render children?.()}
    </ul>
  </div>
</ScrollArea>
