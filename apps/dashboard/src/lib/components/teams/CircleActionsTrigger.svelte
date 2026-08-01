<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button, DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  let leaveDialogOpen = $state(false);
</script>

<LeaveCircleDialog {slug} bind:open={leaveDialogOpen} />

<DropdownContextMenu.Root exclusive>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props: _dropdownProps })}
        <Tooltip.Root delayDuration={300}>
          <Tooltip.Trigger>
            {#snippet child({ props: _tooltipProps })}
              <Button
                {..._tooltipProps}
                {..._dropdownProps}
                variant="ghost"
                class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
                aria-label="More circle actions"
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content><p>More circle actions</p></Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    dropdownAlign="end"
    onCloseAutoFocus={(event) => event.preventDefault()}
  >
    <CircleActions {slug} onLeaveRequest={() => (leaveDialogOpen = true)} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
