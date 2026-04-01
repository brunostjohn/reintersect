<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { mergeProps } from "bits-ui";
  import { Button, Tooltip } from "$lib/components/ui";
  import { cn } from "$lib/utils";

  interface Props extends ComponentProps<typeof Button> {
    tooltip: string;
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
