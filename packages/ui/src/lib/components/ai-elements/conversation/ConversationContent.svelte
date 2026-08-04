<script lang="ts" module>
  import { cn, type WithElementRef } from "#lib/utils.js";
  import type { HTMLAttributes } from "svelte/elements";
  import type { Snippet } from "svelte";

  export interface ConversationContentProps extends WithElementRef<HTMLAttributes<HTMLDivElement>> {
    children?: Snippet;
  }
</script>

<script lang="ts">
  import { getStickToBottomContext } from "#lib/components/ai-elements/conversation/stick-to-bottom-context.svelte.js";
  import { watch } from "runed";

  let {
    class: className,
    children,
    ref = $bindable(null),
    ...restProps
  }: ConversationContentProps = $props();

  const context = getStickToBottomContext();
  let element = $state<HTMLDivElement>();

  watch(
    () => element,
    (element) => {
      if (element) {
        ref = element;
        context.setElement(element);
        // Initial scroll to bottom
        context.scrollToBottom("smooth");
      }
    },
  );
</script>

<div bind:this={element} class={cn("flex-1 overflow-y-auto p-4", className)} {...restProps}>
  {@render children?.()}
</div>
