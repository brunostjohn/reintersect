<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import { type Toggle, Tooltip, toggleVariants } from "$lib/components/ui";
  import { cn, mergeProps } from "$lib/utils";

  interface ToolbarButtonProps extends Omit<ComponentProps<typeof Toggle>, "children"> {
    isActive?: boolean;
    tooltip?: string;
    tooltipOptions?: ComponentProps<typeof Tooltip.Content>;
    disableTooltip?: boolean;
    children?: Snippet;
    keepTooltipOpen?: boolean;
  }

  const {
    isActive,
    children,
    tooltip,
    class: className,
    tooltipOptions,
    disableTooltip,
    keepTooltipOpen,
    ...props
  }: ToolbarButtonProps = $props();
</script>

{#if disableTooltip}
  <button
    type="button"
    class={cn(
      toggleVariants({ variant: "default" }) as string,
      "size-8 p-0",
      { "bg-accent": isActive },
      className
    )}
    {...props as Record<string, unknown>}
  >
    {@render children?.()}
  </button>
{:else}
  <Tooltip.Root delayDuration={500} open={keepTooltipOpen ?? undefined}>
    <Tooltip.Trigger>
      {#snippet child({ props: childProps })}
        <button
          type="button"
          class={cn(
            toggleVariants({ variant: "default" }),
            "size-8 p-0",
            { "bg-accent": isActive },
            className
          )}
          {...mergeProps(childProps, props)}
        >
          {@render children?.()}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content
      {...tooltipOptions}
      class={cn("bg-opacity-50 backdrop-blur-2xl backdrop-saturate-150", tooltipOptions?.class)}
      >{tooltip}</Tooltip.Content
    >
  </Tooltip.Root>
{/if}
