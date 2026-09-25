<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
</script>

<Dropdown.Trigger>
  {#snippet child({ props: dropdownProps })}
    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger {...testIdProps("postActionsTrigger")}>
        {#snippet child({ props: tooltipProps })}
          <Button
            {...mergeProps(tooltipProps, dropdownProps)}
            variant="ghost"
            class="group size-8 rounded-full p-1"
          >
            <Ellipsis class="text-muted-foreground transition-all group-hover:text-foreground" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.common_a11y_more_options()}</Tooltip.Content>
    </Tooltip.Root>
  {/snippet}
</Dropdown.Trigger>
