<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { CircleNotificationMute } from "$lib/hooks";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import ConnectDialog from "$lib/components/connect/ConnectDialog.svelte";
  import { useConnectRequest } from "$lib/components/connect/connectRequest.svelte";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";

  const phone = new IsPhone();

  interface Props {
    teamId: string;
    isOwner: boolean;
    circleMute: CircleNotificationMute;
    notificationMode: TeamNotificationMode | undefined;
    slug: string;
  }

  const { circleMute, notificationMode, slug, teamId, isOwner }: Props = $props();

  const connectRequest = useConnectRequest();

  let leaveDialogOpen = $state(false);
</script>

<LeaveCircleDialog {teamId} {isOwner} bind:open={leaveDialogOpen} />

{#if connectRequest.dialogProps}
  <ConnectDialog {...connectRequest.dialogProps} {teamId} />
{/if}

<DropdownContextMenu.Root exclusive>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <Tooltip.Root delayDuration={300}>
          <Tooltip.Trigger id={dropdownProps.id}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(tooltipProps, dropdownProps)}
                variant="ghost"
                class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
                aria-label={m.circles_actions_more()}
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content><p>{m.circles_actions_more()}</p></Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_actions_label()}
    onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
    dropdownAlign="end"
  >
    <CircleActions
      {slug}
      {circleMute}
      {notificationMode}
      showBookmarkActions
      onLeaveRequest={() => (leaveDialogOpen = true)}
      onConnectRequest={connectRequest.request}
    />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
