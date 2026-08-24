<script lang="ts" module>
  import { cn, type WithElementRef } from "#lib/utils.js";
  import type { HTMLAttributes } from "svelte/elements";
  import type { Snippet } from "svelte";
  import type {
    ToolUIPartApproval,
    ToolUIPartState,
  } from "#lib/components/ai-elements/confirmation/confirmation-context.svelte.js";

  export interface ConfirmationProps extends WithElementRef<HTMLAttributes<HTMLDivElement>> {
    approval?: ToolUIPartApproval;
    state: ToolUIPartState;
    children?: Snippet;
  }
</script>

<script lang="ts">
  import { Alert } from "#lib/components/ui/alert/index.js";
  import { setConfirmationContext } from "#lib/components/ai-elements/confirmation/confirmation-context.svelte.js";

  let {
    class: className,
    approval,
    state,
    children,
    ref = $bindable(null),
    ...restProps
  }: ConfirmationProps = $props();

  // Only render if approval exists and not in input states
  let shouldRender = $derived(
    approval && state !== "input-streaming" && state !== "input-available",
  );

  const contextValue = {
    get approval() {
      return approval;
    },
    get state() {
      return state;
    },
  };

  setConfirmationContext(contextValue);
</script>

{#if shouldRender}
  <Alert bind:ref class={cn("flex flex-col gap-2", className)} {...restProps}>
    {@render children?.()}
  </Alert>
{/if}
