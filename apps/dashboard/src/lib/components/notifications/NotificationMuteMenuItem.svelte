<script lang="ts">
  import type { NotificationMute } from "$lib/hooks";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { NOTIFICATION_MUTE_MAX_HORIZON } from "@reintersect/zero/mutations";
  import {
    describeNotificationMute,
    NOTIFICATION_MUTE_PRESETS,
  } from "$lib/components/notifications/notificationMuteCopy";
  import WhenField from "$lib/components/time/WhenField.svelte";

  interface Props {
    mute: NotificationMute;
    description: string;
    showIcon?: boolean;
  }

  const { mute, description, showIcon = false }: Props = $props();

  const muteDescription = $derived(describeNotificationMute(mute));
  const unavailable = $derived(!mute.isReady || mute.isPending);
</script>

{#if mute.isMuted}
  <DropdownContextMenu.Item
    disabled={unavailable}
    onSelect={() => void mute.setMute({ preset: null })}
  >
    {#if showIcon}
      <Bell class="mr-2 size-4" />
    {/if}
    <span class="min-w-0 flex-1">
      <span class="block">{m.notification_mute_unmute()}</span>
      <span class="block text-sm leading-[1.4] md:text-[11px] text-muted-foreground">
        {muteDescription}
      </span>
    </span>
  </DropdownContextMenu.Item>
{:else}
  <DropdownContextMenu.Sub mobileTitle={m.notification_mute_mute()}>
    <DropdownContextMenu.SubTrigger>
      {#if showIcon}
        <BellOff class="mr-2 size-4" />
      {/if}
      <span>{m.notification_mute_mute()}</span>
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent mobileDescription={description}>
      <WhenField
        max={NOTIFICATION_MUTE_MAX_HORIZON}
        label={m.notification_mute_input_label()}
        placeholder={m.notification_mute_input_placeholder()}
        tooFar={m.notification_mute_too_far()}
      >
        {#snippet pick({ untilMs, content })}
          <DropdownContextMenu.Item
            disabled={unavailable}
            onSelect={() => void mute.setMute({ preset: "custom", until: untilMs })}
          >
            {@render content()}
          </DropdownContextMenu.Item>
        {/snippet}

        {#each NOTIFICATION_MUTE_PRESETS as option (option.preset)}
          {#if option.preset === "indefinite"}
            <DropdownContextMenu.Separator />
          {/if}
          <DropdownContextMenu.Item
            disabled={unavailable}
            onSelect={() => void mute.setMute({ preset: option.preset })}
          >
            {option.label}
          </DropdownContextMenu.Item>
        {/each}
      </WhenField>
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>
{/if}
