<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  const CIRCLE_NOTIFICATION_MUTE_OPTIONS = [
    { label: m.circles_mute_one_hour(), preset: "one_hour" },
    { label: m.circles_mute_eight_hours(), preset: "eight_hours" },
    { label: m.circles_mute_one_day(), preset: "one_day" },
    { label: m.circles_mute_one_week(), preset: "one_week" },
    { label: m.circles_mute_indefinite(), preset: "indefinite" },
  ] as const;
</script>

<script lang="ts">
  import type { CircleNotificationMute } from "$lib/hooks";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { describeCircleMute } from "$lib/components/teams/circleNotificationCopy";

  interface Props {
    circleMute: CircleNotificationMute;
    showIcon?: boolean;
  }

  const { circleMute, showIcon = false }: Props = $props();

  const muteDescription = $derived(describeCircleMute(circleMute));
</script>

{#if circleMute.isMuted}
  <DropdownContextMenu.Item
    disabled={!circleMute.isReady || circleMute.isPending}
    onSelect={() => void circleMute.setMute(null)}
  >
    {#if showIcon}
      <Bell class="mr-2 size-4" />
    {/if}
    <span class="min-w-0 flex-1">
      <span class="block">{m.circles_mute_unmute()}</span>
      <span class="block text-sm leading-[1.4] md:text-[11px] text-muted-foreground">
        {muteDescription}
      </span>
    </span>
  </DropdownContextMenu.Item>
{:else}
  <DropdownContextMenu.Sub mobileTitle={m.circles_mute_mute()}>
    <DropdownContextMenu.SubTrigger>
      {#if showIcon}
        <BellOff class="mr-2 size-4" />
      {/if}
      <span>{m.circles_mute_mute()}</span>
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent mobileDescription={m.circles_mute_description()}>
      {#each CIRCLE_NOTIFICATION_MUTE_OPTIONS as option (option.preset)}
        {#if option.preset === "indefinite"}
          <DropdownContextMenu.Separator />
        {/if}
        <DropdownContextMenu.Item
          disabled={!circleMute.isReady || circleMute.isPending}
          onSelect={() => void circleMute.setMute(option.preset)}
        >
          {option.label}
        </DropdownContextMenu.Item>
      {/each}
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>
{/if}
