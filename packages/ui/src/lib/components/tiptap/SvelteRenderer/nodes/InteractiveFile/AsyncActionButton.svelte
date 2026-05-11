<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AsyncActionTooltips } from "$lib/hooks/useAsyncAction.svelte";
  import Check from "@lucide/svelte/icons/check";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import { mergeProps } from "bits-ui";
  import { Button, type ButtonProps, Tooltip } from "$lib/components/ui";
  import { useAsyncAction } from "$lib/hooks";
  import { cn } from "$lib/utils";

  interface Props extends ButtonProps {
    action: (() => Promise<void>) | (() => void);
    tooltips: AsyncActionTooltips;
    visible: boolean;
    children?: Snippet;
  }

  const { action, tooltips, visible, children, class: className, ...props }: Props = $props();

  const actionStore = useAsyncAction(() => ({
    action,
    visible,
    tooltips,
  }));

  const handleAction = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await actionStore.run();
  };
</script>
<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet child({ props: tooltipProps })}
      <Button
        {...mergeProps(tooltipProps, props)}
        variant="ghost"
        class={cn(
            "flex h-7 w-7 flex-row rounded-none p-0 text-muted-foreground hover:text-foreground",
            "bg-transparent hover:bg-transparent",
            className
          )}
        onclick={handleAction}
        disabled={actionStore.status === "running"}
      >
        {#if actionStore.status === "running"}
          <Loader2 class="size-4 animate-spin" />
        {:else if actionStore.status === "completed"}
          <Check class="size-4 text-green-500" />
        {:else}
          {@render children?.()}
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="bottom"> {actionStore.tooltip} </Tooltip.Content>
</Tooltip.Root>
