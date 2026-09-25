<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    postId: string;
    teamSlug: string;
    live?: boolean;
    variant?: "default" | "floating";
  }

  const { postId, teamSlug, live = true, variant = "default" }: Props = $props();
</script>

{#snippet moreOptionsButton(buttonProps: Record<string, unknown>)}
  <button
    {...buttonProps}
    type="button"
    class={cn(
      "group flex aspect-square items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground",
      variant === "floating" ? "size-11" : "size-7",
    )}
    aria-label={m.common_a11y_more_options()}
  >
    <Ellipsis
      class={cn(variant === "floating" ? "!size-5" : "!size-4", "text-muted-foreground hover:text-foreground")}
    />
  </button>
{/snippet}

{#if live}
  <DropdownContextMenu.Button>
    {#snippet child({ props: dropdownProps })}
      <Tooltip.Root delayDuration={500}>
        <Tooltip.Trigger id={dropdownProps.id}>
          {#snippet child({ props: tooltipProps })}
            {@render moreOptionsButton(mergeProps(tooltipProps, dropdownProps))}
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{m.common_a11y_more_options()}</Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </DropdownContextMenu.Button>
{:else}
  {@render moreOptionsButton({ tabindex: -1, "aria-hidden": true })}
{/if}
