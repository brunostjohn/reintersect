<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { CircleTopbarCall } from "$lib/components/circleChat/shell/types";
  import type { CircleNotificationMute } from "$lib/hooks";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link from "@lucide/svelte/icons/link";
  import Mic from "@lucide/svelte/icons/mic";
  import Phone from "@lucide/svelte/icons/phone";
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
    call?: CircleTopbarCall;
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
        disabled={call.pending || !call.menu.ready}
        data-circle-call-menu-item=""
        onSelect={() => void call.menu.request({ skipPreview: false })}
      >
        <Phone class="mr-2 size-4" />
        <span class="tabular-nums">{call.menu.label}</span>
      </DropdownContextMenu.Item>
      {#if call.menu.startNew}
        <DropdownContextMenu.Item
          closeOnSelect
          disabled={call.pending}
          onSelect={call.menu.startNew}
        >
          <Phone class="mr-2 size-4" />
          <span>{m.calls_action_start()}</span>
        </DropdownContextMenu.Item>
      {/if}
      <DropdownContextMenu.Item
        closeOnSelect
        disabled={call.pending}
        data-record-room-menu-item=""
        onSelect={call.recordRoom}
      >
        <Mic class="mr-2 size-4" />
        <span>
          {call.menu.live ? m.circle_chat_shell_topbar_join_meeting() : m.calls_room_record()}
        </span>
      </DropdownContextMenu.Item>
      {#if call.menu.schedule}
        <DropdownContextMenu.Item closeOnSelect onSelect={call.menu.schedule}>
          <CalendarPlus class="mr-2 size-4" />
          <span>{m.calls_action_schedule()}</span>
        </DropdownContextMenu.Item>
      {/if}
      {#if call.menu.copyLink}
        <DropdownContextMenu.Item closeOnSelect onSelect={call.menu.copyLink}>
          <Link class="mr-2 size-4" />
          <span>{m.calls_action_copy_join_link()}</span>
        </DropdownContextMenu.Item>
      {/if}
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
