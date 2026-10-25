<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { CallProfile, CallVoice } from "$lib/components/calls/types";
  import Captions from "@lucide/svelte/icons/captions";
  import CaptionsOff from "@lucide/svelte/icons/captions-off";
  import Ear from "@lucide/svelte/icons/ear";
  import EarOff from "@lucide/svelte/icons/ear-off";
  import Pencil from "@lucide/svelte/icons/pencil";
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tooltip, useInterval } from "@reintersect/ui";
  import { Duration } from "effect";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { formatElapsed } from "$lib/components/calls/stage/callTime";
  import ConversationTitleInput from "$lib/components/circleChat/corrections/ConversationTitleInput.svelte";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import RecorderVoices from "./RecorderVoices.svelte";

  interface CaptionsControl {
    readonly on: boolean;
    readonly blocked: boolean;
    readonly hint: string | null;
    readonly toggle: () => void;
  }

  interface RecordControl {
    readonly off: boolean;
    readonly pending: boolean;
    readonly toggle: () => void;
  }

  interface RenameControl {
    readonly postId: string;
  }

  interface EndControl {
    readonly label: string;
    readonly pending: boolean;
    readonly run: () => void;
  }

  interface Props {
    joinedAtMs: number | null;
    live: boolean;
    status: string;
    ended?: boolean;
    title: string;
    rename?: RenameControl;
    voices: readonly CallVoice[];
    profiles: ReadonlyMap<string, CallProfile>;
    speakingIdentity: string | null;
    captions?: CaptionsControl;
    record?: RecordControl;
    onAskToJoin?: () => void;
    end: EndControl;
    leading?: Snippet;
  }

  const {
    joinedAtMs,
    live,
    status,
    ended = false,
    title,
    rename,
    voices,
    profiles,
    speakingIdentity,
    captions,
    record,
    onAskToJoin,
    end,
    leading,
  }: Props = $props();

  const QUIET = "h-8 shrink-0 rounded-full px-0 text-muted-foreground hover:text-foreground";

  let nowMs = $state(Date.now());
  let renaming = $state(false);

  useInterval(() => ({
    time: Duration.seconds(1),
    autoStart: true,
    execute: () => {
      nowMs = Date.now();
    },
  }));

  const elapsed = $derived(joinedAtMs === null || ended ? null : formatElapsed(nowMs - joinedAtMs));
  const captionsLabel = $derived(
    captions?.hint ??
      (captions?.on ? m.calls_stage_captions_turn_off() : m.calls_stage_captions_turn_on()),
  );
  const recordLabel = $derived(
    record?.off ? m.calls_stage_on_record_go() : m.calls_stage_off_record_go(),
  );
  const untitled = $derived(title === "");
  const shownTitle = $derived(untitled ? m.calls_room_untitled() : title);

  const titleFocus = { restore: false };

  const closeRename = () => {
    titleFocus.restore = document.activeElement instanceof HTMLInputElement;
    renaming = false;
  };

  const restoreTitleFocus: Attachment<HTMLButtonElement> = (node) => {
    if (!titleFocus.restore) return;

    titleFocus.restore = false;
    node.focus();
  };
</script>

{#snippet hint(label: string, keys?: string)}
  <Tooltip.Content class="flex items-center gap-2">
    <span>{label}</span>
    {#if keys}
      <Shortcut {keys} />
    {/if}
  </Tooltip.Content>
{/snippet}

<header
  class="@container/strip flex h-12 shrink-0 items-center gap-3 border-b border-border/70 px-3 sm:px-4"
>
  {@render leading?.()}

  <div class="flex min-w-0 flex-1 items-center gap-2 text-[13px] leading-5">
    <span
      class={cn(
        "size-2 shrink-0 rounded-full transition-colors",
        live ? "bg-brand-600 dark:bg-brand-300" : "bg-muted-foreground/50",
      )}
      aria-hidden="true"
    ></span>
    {#if ended}
      <span class="min-w-0 truncate text-muted-foreground">{m.calls_room_ended()}</span>
    {:else}
      <span class="sr-only">{status}</span>
      {#if elapsed !== null}
        <span class="shrink-0 font-medium tabular-nums">{elapsed}</span>
      {/if}
      <span class="flex min-w-0 flex-1 items-center">
        {#if rename && renaming}
          <ConversationTitleInput
            postId={rename.postId}
            {title}
            class="text-[13px] font-medium"
            onclose={closeRename}
          />
        {:else if rename}
          <button
            {@attach restoreTitleFocus}
            type="button"
            class="group -mx-1.5 -my-[3px] flex min-w-0 max-w-[calc(100%+0.75rem)] cursor-text items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-start font-medium hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => (renaming = true)}
          >
            <span class={cn("min-w-0 truncate", untitled && "text-muted-foreground")}>
              {shownTitle}
            </span>
            <Pencil
              class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
              aria-hidden="true"
            />
            <span class="sr-only">{` ${m.calls_room_rename()}`}</span>
          </button>
        {:else}
          <span class={cn("min-w-0 truncate font-medium", untitled && "text-muted-foreground")}>
            {shownTitle}
          </span>
        {/if}
      </span>
    {/if}
  </div>

  <div class="ml-auto flex min-w-0 items-center justify-end gap-1">
    <RecorderVoices {voices} {profiles} {speakingIdentity} class="mr-1.5" />

    {#if captions}
      <Tooltip.Root delayDuration={800}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              class={cn(
                QUIET,
                "w-8",
                captions.on && !captions.blocked && "bg-primary text-primary-foreground",
                captions.blocked && "opacity-50",
              )}
              aria-label={captionsLabel}
              aria-pressed={captions.on && !captions.blocked}
              aria-disabled={captions.blocked}
              onclick={captions.toggle}
            >
              {#if captions.blocked}
                <CaptionsOff class="size-4" />
              {:else}
                <Captions class="size-4" />
              {/if}
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        {@render hint(captionsLabel, captions.blocked ? undefined : "C")}
      </Tooltip.Root>
    {/if}

    {#if record}
      <Tooltip.Root delayDuration={800}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              class={cn(QUIET, "w-8", record.off && "bg-primary text-primary-foreground")}
              aria-label={recordLabel}
              aria-pressed={record.off}
              disabled={record.pending}
              onclick={record.toggle}
            >
              {#if record.off}
                <EarOff class="size-4" />
              {:else}
                <Ear class="size-4" />
              {/if}
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        {@render hint(recordLabel)}
      </Tooltip.Root>
    {/if}

    {#if onAskToJoin}
      <Tooltip.Root delayDuration={800}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              class={cn(QUIET, "w-8 gap-1.5 @2xl/strip:w-auto @2xl/strip:px-3")}
              aria-label={m.calls_room_ask_to_join()}
              onclick={onAskToJoin}
            >
              <UserPlus class="size-4" />
              <span class="hidden text-[13px] @2xl/strip:inline">{m.calls_room_ask_to_join()}</span>
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        {@render hint(m.calls_room_ask_to_join())}
      </Tooltip.Root>
    {/if}

    {#if !ended}
      <Button
        class="ml-1 h-8 shrink-0 gap-1.5 rounded-full bg-destructive px-3 text-[13px] font-medium text-white hover:bg-destructive/90 disabled:opacity-50"
        aria-label={end.label}
        disabled={end.pending}
        onclick={end.run}
      >
        {#if end.pending}
          <CallSpinner class="text-white" />
        {:else}
          <PhoneOff class="size-4" />
        {/if}
        <span class="hidden @md/strip:inline">{end.label}</span>
      </Button>
    {/if}
  </div>
</header>
