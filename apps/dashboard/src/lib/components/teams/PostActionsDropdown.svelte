<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    postId: string;
    teamSlug: string;
    live?: boolean;
  }

  const { postId, teamSlug, live = true }: Props = $props();
</script>

{#snippet moreOptionsButton(buttonProps: Record<string, unknown>)}
  <button
    {...buttonProps}
    type="button"
    class="group flex aspect-square size-7 items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground"
    aria-label="More options"
  >
    <Ellipsis class="!size-4 text-muted-foreground hover:text-foreground" />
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
        <Tooltip.Content>More options</Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </DropdownContextMenu.Button>
{:else}
  {@render moreOptionsButton({ tabindex: -1, "aria-hidden": true })}
{/if}
