<script lang="ts">
  import type {
    ActiveCustomStatus,
    MemberPresenceOverride,
    MemberStatusDuration,
  } from "@reintersect/effect/schema";
  import type { ActivePresenceOverride, PresenceChoice } from "$lib/presence/types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import {
    IN_MEETING_STATUS_EMOJI,
    MEMBER_PRESENCE_OVERRIDES,
    MEMBER_STATUS_DURATIONS,
    MEMBER_STATUS_UNTIL_MAX,
    statusUntil,
  } from "@reintersect/effect/schema";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import {
    describeStatusUntil,
    formatStatusTime,
    PRESENCE_CHOICE_LABELS,
    STATUS_DURATION_LABELS,
  } from "$lib/presence/memberStatus";
  import PresenceGlyph from "$lib/presence/PresenceGlyph.svelte";

  interface Props {
    customStatus: ActiveCustomStatus | null;
    inCall: boolean;
    presenceOverride: ActivePresenceOverride | null;
    timeZone: string;
    onEditStatus: () => void;
  }

  const { customStatus, inCall, presenceOverride, timeZone, onEditStatus }: Props = $props();

  const isPhone = useIsPhone();
  const setPresenceOverride = useZeroMutation(() => ({
    mutator: mutators.member.setPresenceOverride,
    errorMessage: m.member_status_update_failed(),
  }));
  const clearCustomStatus = useZeroMutation(() => ({
    mutator: mutators.member.clearCustomStatus,
    errorMessage: m.member_status_update_failed(),
  }));

  const activeChoice = $derived<PresenceChoice>(presenceOverride?.override ?? "online");
  const activeUntil = $derived(describeStatusUntil(presenceOverride?.until ?? null));
  const availabilityLabel = $derived(
    presenceOverride?.until == null
      ? m.member_status_presence_menu({ presence: PRESENCE_CHOICE_LABELS[activeChoice] })
      : m.member_status_presence_menu_until({
          presence: PRESENCE_CHOICE_LABELS[activeChoice],
          time: formatStatusTime(presenceOverride.until),
        }),
  );

  let phoneDurationsFor = $state<MemberPresenceOverride | null>(null);

  const chooseOnline = () => void setPresenceOverride.mutate({ override: null, until: null });

  const choose = (override: MemberPresenceOverride, duration: MemberStatusDuration) =>
    void setPresenceOverride.mutate({
      override,
      until: statusUntil({ duration, now: Date.now(), timeZone })?.getTime() ?? null,
      duration,
      source: "preset",
    });

  const chooseUntil = (override: MemberPresenceOverride, until: number) =>
    void setPresenceOverride.mutate({ override, until, source: "typed" });

  const clearStatus = (event: MouseEvent) => {
    event.stopPropagation();
    void clearCustomStatus.mutate({});
  };
</script>

{#snippet emojiSlot(emoji: string)}
  <span
    aria-hidden="true"
    class="mr-2 flex size-3.5 shrink-0 items-center justify-center max-md:size-5"
  >
    <TextReactionGlyph {emoji} sizePx={14} />
  </span>
{/snippet}

{#snippet choiceLabel(choice: PresenceChoice)}
  <span
    aria-hidden="true"
    class="mr-2 flex size-3.5 shrink-0 items-center justify-center max-md:size-5"
  >
    <PresenceGlyph presence={choice} class="!size-2.5 max-md:!size-3" />
  </span>
  <span class="min-w-0 flex-1">
    <span class="block truncate">{PRESENCE_CHOICE_LABELS[choice]}</span>
    {#if choice === activeChoice && activeUntil}
      <span class="block text-[11px] leading-4 text-muted-foreground max-md:text-sm"
        >{activeUntil}</span
      >
    {/if}
  </span>
  {#if choice === activeChoice}
    <span class="sr-only">{m.member_status_current()}</span>
  {/if}
{/snippet}

{#snippet durations(override: MemberPresenceOverride)}
  <WhenField
    max={MEMBER_STATUS_UNTIL_MAX}
    label={m.member_status_until_input_label()}
    placeholder={m.member_status_until_input_placeholder()}
    tooFar={m.member_status_until_too_far()}
  >
    {#snippet pick({ untilMs, content })}
      <DropdownContextMenu.Item
        data-status-until=""
        onSelect={() => chooseUntil(override, untilMs)}
      >
        {@render content()}
      </DropdownContextMenu.Item>
    {/snippet}

    {#each MEMBER_STATUS_DURATIONS as duration (duration)}
      {#if duration === "forever"}
        <DropdownContextMenu.Separator />
      {/if}
      <DropdownContextMenu.Item
        data-status-duration={duration}
        onSelect={() => choose(override, duration)}
      >
        {STATUS_DURATION_LABELS[duration]}
      </DropdownContextMenu.Item>
    {/each}
  </WhenField>
{/snippet}

{#if inCall}
  <div
    class="flex items-center px-2 py-1.5 text-xs leading-5 max-md:px-3 max-md:py-2.5 max-md:text-base"
    data-call-status=""
  >
    {@render emojiSlot(IN_MEETING_STATUS_EMOJI)}
    <span class="min-w-0 flex-1">
      <span class="block truncate">{m.member_status_in_meeting()}</span>
      <span class="block text-[11px] leading-4 text-muted-foreground max-md:text-sm">
        {m.member_status_in_call_note()}
      </span>
    </span>
  </div>
{/if}

<div class="relative">
  <DropdownContextMenu.Item
    data-custom-status-row=""
    class={customStatus ? "pr-9 max-md:pr-14" : undefined}
    deferSelectUntilClosed
    onSelect={onEditStatus}
  >
    {#if customStatus}
      {@render emojiSlot(customStatus.emoji)}
      <span class="min-w-0 flex-1">
        <span class="block truncate">{customStatus.text || m.member_status_edit()}</span>
        {#if customStatus.until !== null}
          <span class="block text-[11px] leading-4 text-muted-foreground max-md:text-sm">
            {describeStatusUntil(customStatus.until)}
          </span>
        {/if}
      </span>
    {:else}
      <SmilePlus class="mr-2 text-muted-foreground" />
      <span>{m.member_status_set()}</span>
    {/if}
  </DropdownContextMenu.Item>
  {#if customStatus}
    <button
      type="button"
      tabindex={-1}
      aria-label={m.member_status_clear()}
      class="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary max-md:right-2 max-md:size-9 [&_svg]:size-4"
      onclick={clearStatus}
    >
      <X />
    </button>
  {/if}
</div>

<DropdownContextMenu.Sub
  mobileTitle={m.member_status_availability()}
  onOpenChange={(open) => {
    if (!open) phoneDurationsFor = null;
  }}
>
  <DropdownContextMenu.SubTrigger aria-label={availabilityLabel} data-presence-menu="">
    <span
      aria-hidden="true"
      class="mr-2 flex size-3.5 shrink-0 items-center justify-center max-md:size-5"
    >
      <PresenceGlyph presence={activeChoice} class="!size-2.5 max-md:!size-3" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block truncate">{PRESENCE_CHOICE_LABELS[activeChoice]}</span>
      {#if activeUntil}
        <span class="block text-[11px] leading-4 text-muted-foreground max-md:text-sm"
          >{activeUntil}</span
        >
      {/if}
    </span>
  </DropdownContextMenu.SubTrigger>
  <DropdownContextMenu.SubContent class="min-w-52">
    {#if isPhone.current && phoneDurationsFor}
      {@const override = phoneDurationsFor}
      <DropdownContextMenu.Item closeOnSelect={false} onSelect={() => (phoneDurationsFor = null)}>
        <ChevronLeft class="mr-2" />
        {PRESENCE_CHOICE_LABELS[override]}
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Separator />
      {@render durations(override)}
    {:else}
      <DropdownContextMenu.Item data-presence-choice="online" onSelect={chooseOnline}>
        {@render choiceLabel("online")}
        {#if activeChoice === "online"}
          <span class="ml-auto flex shrink-0 pl-4"><Check /></span>
        {/if}
      </DropdownContextMenu.Item>
      {#each MEMBER_PRESENCE_OVERRIDES as override (override)}
        {#if isPhone.current}
          <DropdownContextMenu.Item
            data-presence-choice={override}
            closeOnSelect={false}
            onSelect={() => (phoneDurationsFor = override)}
          >
            {@render choiceLabel(override)}
            {#if override === activeChoice}
              <Check class="ml-2" />
            {/if}
            <span class="ml-auto flex shrink-0 pl-4"><ChevronRight /></span>
          </DropdownContextMenu.Item>
        {:else}
          <DropdownContextMenu.Sub>
            <DropdownContextMenu.SubTrigger data-presence-choice={override}>
              {@render choiceLabel(override)}
              {#if override === activeChoice}
                <Check class="ml-2" />
              {/if}
            </DropdownContextMenu.SubTrigger>
            <DropdownContextMenu.SubContent class="min-w-44"
              >{@render durations(override)}</DropdownContextMenu.SubContent
            >
          </DropdownContextMenu.Sub>
        {/if}
      {/each}
    {/if}
  </DropdownContextMenu.SubContent>
</DropdownContextMenu.Sub>
