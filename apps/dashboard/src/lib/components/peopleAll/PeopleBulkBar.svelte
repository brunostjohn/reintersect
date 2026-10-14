<script lang="ts">
  import type { NotificationMuteOnChoice } from "@reintersect/zero/mutations";
  import type { NamedPeopleSignal } from "./types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { Button, DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { NOTIFICATION_MUTE_MAX_HORIZON } from "@reintersect/zero/mutations";
  import { Array } from "effect";
  import { analytics } from "$lib/analytics";
  import { NOTIFICATION_MUTE_PRESETS } from "$lib/components/notifications/notificationMuteCopy";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";
  import { isUnread } from "./personRanking";

  interface Props {
    signals: ReadonlyArray<NamedPeopleSignal>;
    onDone: () => void;
  }

  const { signals, onDone }: Props = $props();

  const ACTION_CLASS = "whitespace-nowrap max-md:gap-1.5 max-md:px-2";

  const mute = useZeroMutation(() => ({
    mutator: mutators.message.mute,
    errorMessage: m.people_all_bulk_mute_failed(),
  }));
  const unmute = useZeroMutation(() => ({
    mutator: mutators.message.unmute,
    errorMessage: m.people_all_bulk_unmute_failed(),
  }));
  const readMessages = useZeroMutation(() => ({
    mutator: mutators.message.readMessages,
    errorMessage: m.people_all_bulk_mark_read_failed(),
  }));
  const markNotificationsRead = useZeroMutation(() => ({
    mutator: mutators.notifications.markReadByReadKey,
  }));

  const allMuted = $derived(signals.length > 0 && Array.every(signals, ({ muted }) => muted));

  const unmuteAll = () => {
    Array.forEach(signals, ({ personId }) => void unmute.mutate({ fromMemberId: personId }));
    analytics.capture("people_bulk_action", { action: "unmute", count: signals.length });
    onDone();
  };

  const muteAll = (choice: NotificationMuteOnChoice) => {
    Array.forEach(
      signals,
      ({ personId }) =>
        void mute.mutate({ fromMemberId: personId, conversationId: createId(), ...choice }),
    );
    analytics.capture("people_bulk_action", { action: "mute", count: signals.length });
    onDone();
  };

  const markAllRead = () => {
    Array.forEach(Array.filter(signals, isUnread), ({ personId }) => {
      void readMessages.mutate({ fromMemberId: personId });
      void markNotificationsRead.mutate({ readKey: NotificationKeys.conversation(personId) });
    });
    analytics.capture("people_bulk_action", { action: "mark_read", count: signals.length });
    onDone();
  };
</script>

<div
  role="toolbar"
  aria-label={m.people_all_bulk_label()}
  class="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center gap-1 rounded-xl border border-border/70 bg-background p-1.5 shadow-lg max-md:fixed max-md:inset-x-4 max-md:bottom-4 max-md:w-auto max-md:justify-between"
  {...testIdProps("peopleBulkBar")}
>
  <span
    class="whitespace-nowrap px-2 text-[13px] tabular-nums text-muted-foreground max-md:px-1.5"
    aria-live="polite"
  >
    {m.people_all_selected({ count: signals.length })}
  </span>
  {#if allMuted}
    <Button variant="ghost" size="sm" class={ACTION_CLASS} onclick={unmuteAll}>
      <Bell class="size-4" />
      {m.people_all_bulk_unmute()}
    </Button>
  {:else}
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
              {m.people_all_bulk_mute()}
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content
        mobileAccessibleLabel={m.people_all_bulk_mute()}
        dropdownAlign="start"
      >
        <WhenField
          max={NOTIFICATION_MUTE_MAX_HORIZON}
          label={m.notification_mute_input_label()}
          placeholder={m.notification_mute_input_placeholder()}
          tooFar={m.notification_mute_too_far()}
        >
          {#snippet pick({ untilMs, content })}
            <DropdownContextMenu.Item
              onSelect={() => muteAll({ preset: "custom", until: untilMs })}
            >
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
  {/if}
  <Button
    variant="ghost"
    size="sm"
    class={ACTION_CLASS}
    disabled={!Array.some(signals, isUnread)}
    onclick={markAllRead}
  >
    <Check class="size-4" />
    {m.people_all_bulk_mark_read()}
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
