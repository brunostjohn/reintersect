<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { m } from "@reintersect/copy/messages";
  import { Pagination as PaginationPrimitive } from "bits-ui";
  import { buttonVariants } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...restProps
  }: PaginationPrimitive.PrevButtonProps = $props();
</script>

{#snippet Fallback()}
  <ChevronLeft class="size-4" />
  <span>{m.common_actions_previous()}</span>
{/snippet}

<PaginationPrimitive.PrevButton
  bind:ref
  class={cn(
    buttonVariants({
      variant: "ghost",
      class: "gap-1 pl-2.5",
    }),
    className
  )}
  children={children || Fallback}
  {...restProps}
/>
