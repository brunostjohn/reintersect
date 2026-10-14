<script lang="ts">
  import type { ActiveCustomStatus, MemberStatusDuration } from "@reintersect/effect/schema";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { CustomStatusPreset } from "$lib/presence/types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import {
    CUSTOM_STATUS_TEXT_MAX,
    MEMBER_STATUS_DURATIONS,
    MEMBER_STATUS_UNTIL_MAX,
    statusUntil,
  } from "@reintersect/effect/schema";
  import {
    Button,
    DropdownContextMenu,
    Input,
    Label,
    Popover,
    ResponsiveDialog,
    useIsPhone,
  } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Match } from "effect";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import {
    CUSTOM_STATUS_PRESETS,
    DEFAULT_STATUS_EMOJI,
    describeStatusUntil,
    STATUS_DURATION_LABELS,
  } from "$lib/presence/memberStatus";

  interface Props {
    status: ActiveCustomStatus | null;
    timeZone: string;
    onDone: () => void;
  }

  const { status, timeZone, onDone }: Props = $props();

  const KEEP_UNTIL = "keep";
  const TYPED_UNTIL = "typed";

  type ClearAfter = MemberStatusDuration | typeof KEEP_UNTIL | typeof TYPED_UNTIL;

  const isPhone = useIsPhone();
  const setCustomStatus = useZeroMutation(() => ({
    mutator: mutators.member.setCustomStatus,
    errorMessage: m.member_status_update_failed(),
  }));
  const clearCustomStatus = useZeroMutation(() => ({
    mutator: mutators.member.clearCustomStatus,
    errorMessage: m.member_status_update_failed(),
  }));

  // svelte-ignore state_referenced_locally
  const initial = status;
  const keptUntil = initial?.until ?? null;
  const clearAfterOptions: ReadonlyArray<ClearAfter> =
    keptUntil === null ? MEMBER_STATUS_DURATIONS : [KEEP_UNTIL, ...MEMBER_STATUS_DURATIONS];

  const initialClearAfter = (): ClearAfter => {
    if (initial === null) return "today";

    return keptUntil === null ? "forever" : KEEP_UNTIL;
  };

  let emoji = $state(initial?.emoji ?? null);
  let text = $state(initial?.text ?? "");
  let clearAfter = $state<ClearAfter>(initialClearAfter());
  let typedUntil = $state<number | null>(null);
  let emojiOpen = $state(false);

  const trimmedText = $derived(text.trim());
  const draftEmpty = $derived(emoji === null && trimmedText === "");

  const untilLabel = (until: number | null) =>
    describeStatusUntil(until) ?? STATUS_DURATION_LABELS.forever;

  const clearAfterLabel = (option: ClearAfter) =>
    Match.value(option).pipe(
      Match.when(KEEP_UNTIL, () => untilLabel(keptUntil)),
      Match.when(TYPED_UNTIL, () => untilLabel(typedUntil)),
      Match.orElse((duration) => STATUS_DURATION_LABELS[duration]),
    );

  const timingFor = (option: ClearAfter) =>
    Match.value(option).pipe(
      Match.when(KEEP_UNTIL, () => ({ until: keptUntil })),
      Match.when(TYPED_UNTIL, () => ({ until: typedUntil, source: "typed" as const })),
      Match.orElse((duration) => ({
        until: statusUntil({ duration, now: Date.now(), timeZone })?.getTime() ?? null,
        duration,
        source: "preset" as const,
      })),
    );

  const pickEmoji = (pick: EmojiPick) => {
    emoji = reactionKeyForPick(pick);
    emojiOpen = false;
  };

  const applyPreset = (preset: CustomStatusPreset) => {
    ({ emoji, text, duration: clearAfter } = preset);
  };

  const chooseTypedUntil = (until: number) => {
    typedUntil = until;
    clearAfter = TYPED_UNTIL;
  };

  const save = () => {
    if (draftEmpty) return;

    void setCustomStatus.mutate({
      emoji: emoji ?? DEFAULT_STATUS_EMOJI,
      text: trimmedText === "" ? null : trimmedText,
      ...timingFor(clearAfter),
    });
    onDone();
  };

  const clear = () => {
    void clearCustomStatus.mutate({});
    onDone();
  };

  const saveOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.isComposing) return;

    event.preventDefault();
    save();
  };
</script>

<div class="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 pb-2 pt-1.5">
  <div class="flex items-center gap-2">
    <Popover.Root bind:open={emojiOpen}>
      <Popover.Trigger
        class="flex size-10 shrink-0 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label={m.member_status_choose_emoji()}
        data-status-emoji-button=""
      >
        {#if emoji}
          <TextReactionGlyph {emoji} sizePx={20} />
        {:else}
          <SmilePlus class="size-4 text-muted-foreground" />
        {/if}
      </Popover.Trigger>
      <Popover.Content class="w-fit max-w-[calc(100vw-2rem)] p-0" align="start">
        <WorkspaceEmojiPicker surface="status" fullWidth={isPhone.current} onPick={pickEmoji} />
      </Popover.Content>
    </Popover.Root>
    <div class="relative min-w-0 flex-1">
      <Label for="custom-status-text" class="sr-only">{m.member_status_text_label()}</Label>
      <Input
        id="custom-status-text"
        bind:value={text}
        maxlength={CUSTOM_STATUS_TEXT_MAX}
        placeholder={m.member_status_text_placeholder()}
        autocomplete="off"
        autofocus={!isPhone.current}
        class="pr-16"
        aria-describedby="custom-status-counter"
        onkeydown={saveOnEnter}
      />
      <span
        id="custom-status-counter"
        class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] tabular-nums text-muted-foreground"
        class:text-foreground={text.length >= CUSTOM_STATUS_TEXT_MAX}
      >
        {m.member_status_counter({ count: text.length, max: CUSTOM_STATUS_TEXT_MAX })}
      </span>
    </div>
  </div>

  {#if draftEmpty}
    <section aria-labelledby="custom-status-suggestions" class="-mx-2 flex flex-col">
      <h3
        id="custom-status-suggestions"
        class="px-2 pb-1 text-xs font-medium text-muted-foreground"
      >
        {m.member_status_suggestions()}
      </h3>
      {#each CUSTOM_STATUS_PRESETS as preset (preset.text)}
        <button
          type="button"
          class="flex min-h-9 items-center gap-2.5 rounded-md px-2 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none max-md:min-h-11"
          onclick={() => applyPreset(preset)}
        >
          <span
            aria-hidden="true"
            class="flex size-5 shrink-0 items-center justify-center text-base leading-none"
          >
            {preset.emoji}
          </span>
          <span class="min-w-0 truncate">{preset.text}</span>
          <span class="ml-auto shrink-0 pl-3 text-[13px] text-muted-foreground">
            {STATUS_DURATION_LABELS[preset.duration]}
          </span>
        </button>
      {/each}
    </section>
  {/if}

  <div class="flex flex-col gap-2">
    <Label for="custom-status-clear-after">{m.member_status_clear_after()}</Label>
    <DropdownContextMenu.Root>
      <DropdownContextMenu.Area class="flex w-full" shouldOpen={() => false}>
        <DropdownContextMenu.Button id="custom-status-clear-after">
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              class="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              data-status-clear-after=""
            >
              <span class="min-w-0 truncate">{clearAfterLabel(clearAfter)}</span>
              <ChevronDown class="size-4 shrink-0 opacity-50" aria-hidden="true" />
            </button>
          {/snippet}
        </DropdownContextMenu.Button>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content
        mobileAccessibleLabel={m.member_status_clear_after()}
        dropdownAlign="start"
        dropdownClass="w-[--bits-dropdown-menu-anchor-width] min-w-56"
      >
        <WhenField
          max={MEMBER_STATUS_UNTIL_MAX}
          label={m.member_status_until_input_label()}
          placeholder={m.member_status_until_input_placeholder()}
          tooFar={m.member_status_until_too_far()}
          class="w-full"
        >
          {#snippet pick({ untilMs, content })}
            <DropdownContextMenu.Item onSelect={() => chooseTypedUntil(untilMs)}>
              {@render content()}
            </DropdownContextMenu.Item>
          {/snippet}

          {#each clearAfterOptions as option (option)}
            <DropdownContextMenu.Item onSelect={() => (clearAfter = option)}>
              <span class="min-w-0 flex-1 truncate">{clearAfterLabel(option)}</span>
              {#if option === clearAfter}
                <Check class="ml-3" aria-hidden="true" />
              {/if}
            </DropdownContextMenu.Item>
          {/each}
        </WhenField>
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  </div>
</div>

<ResponsiveDialog.Footer
  class="shrink-0 gap-2 p-5 pt-4"
  drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
>
  {#if initial}
    <Button
      variant="ghost"
      class="min-h-11 text-muted-foreground sm:mr-auto sm:min-h-10"
      onclick={clear}
    >
      {m.member_status_clear()}
    </Button>
  {/if}
  {#if !isPhone.current}
    <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
  {/if}
  <ResponsiveDialog.Action
    class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 sm:min-h-10"
    onclick={save}
    disabled={draftEmpty}
  >
    {m.common_actions_save()}
  </ResponsiveDialog.Action>
</ResponsiveDialog.Footer>
