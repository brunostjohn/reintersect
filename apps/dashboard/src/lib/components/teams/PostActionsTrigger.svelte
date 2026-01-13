<script lang="ts">
  import { Button, mergeProps, Dropdown, Tooltip } from "@reintersect/ui";
  import { Ellipsis } from "@reintersect/ui/icons";
  import { testIdProps } from "$lib/utils";
</script>

<Dropdown.Trigger>
  {#snippet child({ props: dropdownProps })}
    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <Button
            {...testIdProps("postActionsTrigger")}
            {...mergeProps(tooltipProps, dropdownProps)}
            variant="ghost"
            class="group size-8 rounded-full p-1"
          >
            <Ellipsis class="text-muted-foreground transition-all group-hover:text-foreground" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>More options</Tooltip.Content>
    </Tooltip.Root>
  {/snippet}
</Dropdown.Trigger>
