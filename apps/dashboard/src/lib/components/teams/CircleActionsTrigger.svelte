<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  let leaveDialogOpen = $state(false);
</script>

<LeaveCircleDialog {slug} bind:open={leaveDialogOpen} />

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props: dropdownProps })}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props: tooltipProps })}
            <Button
              {...mergeProps(tooltipProps, dropdownProps)}
              variant="outline"
              aria-label="More actions"
            >
              <Ellipsis />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>More actions</Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
    <CircleActions {slug} onLeaveRequest={() => (leaveDialogOpen = true)} />
  </Dropdown.Content>
</Dropdown.Root>
