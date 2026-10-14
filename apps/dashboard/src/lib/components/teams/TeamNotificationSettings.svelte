<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { CircleNotificationMute } from "$lib/hooks";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import BellRing from "@lucide/svelte/icons/bell-ring";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import NotificationMuteMenuItem from "$lib/components/notifications/NotificationMuteMenuItem.svelte";
  import CircleAppStreamNotificationItems from "$lib/components/teams/CircleAppStreamNotificationItems.svelte";
  import CircleNotificationModeItems from "$lib/components/teams/CircleNotificationModeItems.svelte";

  interface Props {
    circleMute: CircleNotificationMute;
    notificationMode: TeamNotificationMode | undefined;
    teamId: string | null;
    teamSlug: string;
  }

  const { circleMute, notificationMode, teamId, teamSlug }: Props = $props();

  const phone = new IsPhone();

  let dropdownOpen = $state(false);

  const selectedMode = $derived(notificationMode === "all" ? "all" : "relevant");
</script>

<DropdownContextMenu.Root bind:dropdownOpen exclusive>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <Tooltip.Root delayDuration={300} disabled={dropdownOpen}>
          <Tooltip.Trigger id={dropdownProps.id}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(tooltipProps, dropdownProps)}
                variant="ghost"
                class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
                disabled={!circleMute.isReady || circleMute.isPending}
                aria-label={m.circles_notification_settings()}
              >
                {#if circleMute.isMuted}
                  <BellOff class="size-[15px]" />
                {:else if selectedMode === "all"}
                  <BellRing class="size-[15px]" />
                {:else}
                  <Bell class="size-[15px]" />
                {/if}
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{m.circles_notification_settings()}</Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_notification_settings()}
    dropdownAlign="end"
    onCloseAutoFocus={(event) => { if (!phone.current) event.preventDefault(); }}
  >
    <CircleNotificationModeItems {teamSlug} {notificationMode} />
    <DropdownContextMenu.Separator />
    <NotificationMuteMenuItem mute={circleMute} description={m.circles_mute_description()} />
    {#if teamId}
      <CircleAppStreamNotificationItems {teamId} {teamSlug} />
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
