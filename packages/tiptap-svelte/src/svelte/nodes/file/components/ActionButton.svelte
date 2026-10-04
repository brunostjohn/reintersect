<script lang="ts">
  import type { Snippet } from "svelte";
  import Button, { type ButtonProps } from "@reintersect/ui/components/Button";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { cn, mergeProps } from "@reintersect/ui/utils";

  interface Props extends ButtonProps {
    tooltip: string;
    children?: Snippet;
  }

  const { tooltip, children, class: className, ...props }: Props = $props();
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
      >
        {@render children?.()}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="bottom"> {tooltip} </Tooltip.Content>
</Tooltip.Root>
