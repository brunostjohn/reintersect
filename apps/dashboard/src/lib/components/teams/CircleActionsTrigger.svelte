<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { CircleNotificationMute } from "$lib/hooks";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import ConnectDialog from "$lib/components/connect/ConnectDialog.svelte";
  import { useConnectRequest } from "$lib/components/connect/connectRequest.svelte";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import LeaveCircleDialog from "$lib/components/teams/LeaveCircleDialog.svelte";

  const phone = new IsPhone();

  interface CircleCallAction {
    pending: boolean;
    start: () => void;
  }

  interface Props {
    teamId: string;
    isOwner: boolean;
    circleMute: CircleNotificationMute;
    notificationMode: TeamNotificationMode | undefined;
    slug: string;
    call?: CircleCallAction;
  }

  const { circleMute, notificationMode, slug, teamId, isOwner, call }: Props = $props();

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
    {#if call}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={call.pending}
        data-circle-call-menu-item=""
        onSelect={call.start}
      >
        <Phone class="mr-2 size-4" />
        <span>{m.calls_action_start()}</span>
      </DropdownContextMenu.Item>
    {/if}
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
