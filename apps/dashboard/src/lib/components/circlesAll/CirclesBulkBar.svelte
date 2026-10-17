<script lang="ts">
  import type { NotificationMuteChoice } from "@reintersect/zero/mutations";
  import type { CirclesAllSignal } from "./types";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Check from "@lucide/svelte/icons/check";
  import LogOut from "@lucide/svelte/icons/log-out";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { teamHead } from "@reintersect/zero/helpers";
  import { NOTIFICATION_MUTE_MAX_HORIZON } from "@reintersect/zero/mutations";
  import { Array } from "effect";
  import { analytics } from "$lib/analytics";
  import { NOTIFICATION_MUTE_PRESETS } from "$lib/components/notifications/notificationMuteCopy";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { testIdProps } from "$lib/utils";
  import CirclesLeaveDialog from "./CirclesLeaveDialog.svelte";

  interface Props {
    signals: ReadonlyArray<CirclesAllSignal>;
    onDone: () => void;
  }

  const { signals, onDone }: Props = $props();

  const ACTION_CLASS = "whitespace-nowrap max-md:gap-1.5 max-md:px-2";

  let leaveOpen = $state(false);

  const chatFlag = useCircleChatFlag();
  const mute = useZeroMutation(() => ({
    mutator: mutators.teamMember.setNotificationMute,
    errorMessage: m.errors_circle_mute_update_failed(),
  }));
  const markActivityRead = useZeroMutation(() => ({
    mutator: mutators.teamMember.markAllActivityRead,
    errorMessage: m.errors_circle_mark_read_failed(),
  }));
  const markChatRead = useZeroMutation(() => ({ mutator: mutators.circleChat.markRead }));

  const muteAll = (choice: NotificationMuteChoice) => {
    Array.forEach(signals, ({ team }) => void mute.mutate({ teamSlug: team.slug, ...choice }));
    analytics.capture("circles_bulk_action", { action: "mute", count: signals.length });
    onDone();
  };

  const markAllRead = () => {
    Array.forEach(signals, ({ team }) => {
      void markActivityRead.mutate({ teamId: team.id });

      const { latestStreamEntryId } = teamHead(team);

      if (chatFlag.flagValue === true && team.kind === "chat" && latestStreamEntryId != null) {
        void markChatRead.mutate({ teamId: team.id, entryId: latestStreamEntryId });
      }
    });
    analytics.capture("circles_bulk_action", { action: "mark_read", count: signals.length });
    onDone();
  };

  const left = (count: number) => {
    analytics.capture("circles_bulk_action", { action: "leave", count });
    onDone();
  };
</script>

<CirclesLeaveDialog {signals} bind:open={leaveOpen} onLeft={left} />

<div
  role="toolbar"
  aria-label={m.circles_all_bulk_label()}
  class="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center gap-1 rounded-xl border border-border/70 bg-background p-1.5 shadow-lg max-md:fixed max-md:inset-x-4 max-md:bottom-4 max-md:w-auto max-md:justify-between"
  {...testIdProps("circlesBulkBar")}
>
  <span
    class="whitespace-nowrap px-2 text-[13px] tabular-nums text-muted-foreground max-md:px-1.5"
    aria-live="polite"
  >
    {m.circles_all_selected({ count: signals.length })}
  </span>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="sm"
            class={ACTION_CLASS}
            disabled={signals.length === 0}
          >
            <BellOff class="size-4" />
            {m.circles_all_bulk_mute()}
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.circles_all_bulk_mute()}
      dropdownAlign="start"
    >
      <WhenField
        max={NOTIFICATION_MUTE_MAX_HORIZON}
        label={m.notification_mute_input_label()}
        placeholder={m.notification_mute_input_placeholder()}
        tooFar={m.notification_mute_too_far()}
      >
        {#snippet pick({ untilMs, content })}
          <DropdownContextMenu.Item onSelect={() => muteAll({ preset: "custom", until: untilMs })}>
            {@render content()}
          </DropdownContextMenu.Item>
        {/snippet}

        {#each NOTIFICATION_MUTE_PRESETS as option (option.preset)}
          {#if option.preset === "indefinite"}
            <DropdownContextMenu.Separator />
          {/if}
          <DropdownContextMenu.Item onSelect={() => muteAll({ preset: option.preset })}>
            {option.label}
          </DropdownContextMenu.Item>
        {/each}
      </WhenField>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
  <Button
    variant="ghost"
    size="sm"
    class={ACTION_CLASS}
    disabled={signals.length === 0}
    onclick={markAllRead}
  >
    <Check class="size-4" />
    {m.circles_all_bulk_mark_read()}
  </Button>
  <Button
    variant="ghost"
    size="sm"
    class={cn(ACTION_CLASS, "text-destructive hover:text-destructive")}
    disabled={signals.length === 0}
    onclick={() => (leaveOpen = true)}
  >
    <LogOut class="size-4" />
    {m.circles_all_bulk_leave()}
  </Button>
  <Button
    variant="ghost"
    size="icon"
    class="size-8 max-md:hidden"
    aria-label={m.common_actions_done()}
    onclick={onDone}
  >
    <X class="size-4" />
  </Button>
</div>
