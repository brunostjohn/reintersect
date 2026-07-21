<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import ContextMenuContext from "$lib/components/dropdownContextMenu/utils/ContextMenuContext.svelte";
  import { contextMenuInvocationContextKey } from "$lib/components/dropdownContextMenu/utils/contextKeys";
  import { createContextMenuInvocationState } from "$lib/components/dropdownContextMenu/utils/contextMenuInvocationState.svelte";
  import { ContextMenu } from "$lib/components/ui";

  interface Props {
    children?: Snippet;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    dir?: "ltr" | "rtl";
  }

  let { children, open = $bindable(false), onOpenChange, dir = "ltr" }: Props = $props();

  const contextMenuInvocation = createContextMenuInvocationState();
  setContext(contextMenuInvocationContextKey, contextMenuInvocation);

  $effect(() => {
    if (!open) {
      contextMenuInvocation.clear();
    }
  });
</script>

<ContextMenu.Root bind:open {dir} {onOpenChange}>
  <ContextMenuContext> {@render children?.()} </ContextMenuContext>
</ContextMenu.Root>
