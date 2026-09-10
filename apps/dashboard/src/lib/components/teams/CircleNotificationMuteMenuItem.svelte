<script module lang="ts">
  import { Duration } from "effect";

  const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));
  const CIRCLE_NOTIFICATION_MUTE_OPTIONS = [
    { label: "For 1 hour", preset: "one_hour" },
    { label: "For 8 hours", preset: "eight_hours" },
    { label: "For 24 hours", preset: "one_day" },
    { label: "For 1 week", preset: "one_week" },
    { label: "Until I turn it back on", preset: "indefinite" },
  ] as const;
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    weekday: "short",
  });
</script>

<script lang="ts">
  import type { CircleNotificationMute } from "$lib/hooks";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    circleMute: CircleNotificationMute;
    showIcon?: boolean;
  }

  const { circleMute, showIcon = false }: Props = $props();

  const muteDescription = $derived.by(() => {
    if (circleMute.mutedUntil === null) return "Muted until you turn it back on";

    const originalDuration =
      circleMute.mutedAt === null ? 0 : circleMute.mutedUntil - circleMute.mutedAt;
    const formatter = originalDuration >= ONE_DAY_MILLIS ? dateFormatter : timeFormatter;

    return `Muted until ${formatter.format(circleMute.mutedUntil)}`;
  });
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
      <span class="block">Unmute</span>
      <span class="block text-sm leading-[1.4] md:text-[11px] text-muted-foreground">
        {muteDescription}
      </span>
    </span>
  </DropdownContextMenu.Item>
{:else}
  <DropdownContextMenu.Sub mobileTitle="Mute">
    <DropdownContextMenu.SubTrigger>
      {#if showIcon}
        <BellOff class="mr-2 size-4" />
      {/if}
      <span>Mute</span>
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent
      mobileDescription="Pause alerts from this circle, including mentions."
    >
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
