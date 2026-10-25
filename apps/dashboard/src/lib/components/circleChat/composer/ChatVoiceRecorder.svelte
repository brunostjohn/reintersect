<script module lang="ts">
  const BAR_COUNT = 40;

  const SAMPLE_EVERY_MS = 60;

  const QUIET_BAR = 0.08;

  const EXIT_FADE_MS = 150;

  const TROUBLE: ReadonlySet<string> = new Set(["denied", "missing", "failed"]);
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { VoiceDiscardConfirm, VoiceDiscardTrigger, VoiceRecorderControls } from "./types";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { formatClock } from "@reintersect/voice";
  import { Array } from "effect";
  import { watch } from "runed";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { focusStayedWithin } from "./composerFocus";
  import {
    COMPOSER_ACTION_CLASS,
    COMPOSER_ACTIONS_ROW_CLASS,
    COMPOSER_HINT_CLASS,
  } from "./composerSurface";
  import { CONFIRM_DISCARD_MS } from "./types";

  interface Props {
    strip: VoiceRecorderControls;
    onsend: () => void;
    oncancel: (trigger: VoiceDiscardTrigger) => void;
    class?: string;
  }

  const { strip, onsend, oncancel, class: className }: Props = $props();

  let confirm = $state.raw<VoiceDiscardConfirm>();
  let root = $state<HTMLFieldSetElement>();

  const levels = Array.makeBy(BAR_COUNT, () => QUIET_BAR);

  const phase = $derived(strip.phase);
  const trouble = $derived(TROUBLE.has(phase));
  const sendable = $derived(phase === "recording" || phase === "paused" || phase === "capped");
  const busy = $derived(phase === "finishing");
  const live = $derived(phase === "recording");
  const clock = $derived(formatClock(strip.elapsedMs));
  const troubleText = $derived.by(() => {
    if (phase === "denied") return m.voice_memos_mic_denied();
    if (phase === "missing") return m.voice_memos_mic_missing();

    return m.voice_memos_mic_failed();
  });
  const status = $derived.by(() => {
    if (phase === "requesting") return m.voice_memos_starting();
    if (phase === "recording") return m.voice_memos_status_recording();
    if (phase === "paused") return m.voice_memos_status_paused();
    if (phase === "capped") return m.voice_memos_cap_reached();
    if (trouble) return troubleText;

    return "";
  });

  const requestCancel = (trigger: VoiceDiscardTrigger) => {
    if (!(sendable && strip.elapsedMs >= CONFIRM_DISCARD_MS)) {
      oncancel(trigger);
      return;
    }

    const resumeAfter = phase === "recording";

    strip.pause();
    confirm = {
      keep: () => {
        confirm = undefined;
        if (resumeAfter) strip.resume();
      },
      discard: () => {
        confirm = undefined;
        oncancel(trigger);
      },
    };
  };

  const send = () => {
    if (confirm === undefined && sendable) onsend();
  };

  const togglePause = () => {
    if (phase === "recording") strip.pause();
    else strip.resume();
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (confirm === undefined) requestCancel("esc");
      else confirm.keep();
      return;
    }
    if (event.key !== "Enter" || event.isComposing || confirm !== undefined) return;

    event.preventDefault();
    send();
  };

  watch(
    [() => phase, () => confirm],
    () => {
      if (document.activeElement === document.body) root?.focus({ preventScroll: true });
    },
    { lazy: true },
  );

  const focusOnMount: Attachment<HTMLElement> = (node) => {
    node.focus({ preventScroll: true });
  };

  const takeFocus: Attachment<HTMLElement> = (node) => {
    if (focusStayedWithin(node.closest("[data-chat-composer]"))) {
      node.focus({ preventScroll: true });
    }
  };

  const keys: Attachment<HTMLElement> = (node) => on(node, "keydown", onkeydown);

  const liveWaveform: Attachment<HTMLElement> = (node) => {
    const bars = Array.filter([...node.children], (child) => child instanceof HTMLElement);
    const state = { frame: 0, sampledAt: 0 };

    const draw = (time: number) => {
      state.frame = requestAnimationFrame(draw);
      if (strip.phase !== "recording" || time - state.sampledAt < SAMPLE_EVERY_MS) return;

      state.sampledAt = time;
      levels.shift();
      levels.push(Math.max(QUIET_BAR, strip.level()));
      for (const [index, bar] of bars.entries()) {
        bar.style.transform = `scaleY(${levels[index] ?? QUIET_BAR})`;
      }
    };

    state.frame = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(state.frame);
  };
</script>

<fieldset
  bind:this={root}
  tabindex="-1"
  aria-label={m.voice_memos_recording_label()}
  class={cn("flex min-w-0 flex-col outline-none", className)}
  data-voice-recorder={phase}
  out:fade={{ duration: prefersReducedMotion.current ? 0 : EXIT_FADE_MS }}
  {@attach keys}
  {@attach takeFocus}
>
  <span class="sr-only" aria-live="polite">{status}</span>

  <div class="flex min-h-0 flex-1 items-center gap-2.5 px-3">
    {#if trouble}
      <MicOff class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p class="min-w-0 flex-1 text-[13px] leading-5 text-muted-foreground [text-wrap:pretty]">
        {troubleText}
      </p>
    {:else}
      <span
        aria-hidden="true"
        class={cn(
          "voice-live-dot size-2 shrink-0 rounded-full transition-colors",
          live ? "bg-brand-600 dark:bg-brand-300" : "bg-muted-foreground/45",
        )}
        data-live={live ? "" : undefined}
      ></span>
      <span class="w-10 shrink-0 text-sm font-medium tabular-nums">{clock}</span>
      <div
        aria-hidden="true"
        class={cn(
          "flex h-6 min-w-0 flex-1 items-center justify-between gap-[3px] overflow-hidden transition-opacity",
          !live && "opacity-60",
        )}
        {@attach liveWaveform}
      >
        {#each Array.range(1, BAR_COUNT) as bar (bar)}
          <span
            class="h-full w-[3px] shrink-0 origin-center rounded-full bg-foreground/70 transition-transform duration-75 ease-out motion-reduce:transition-none"
            style:transform="scaleY({QUIET_BAR})"
          ></span>
        {/each}
      </div>
    {/if}
  </div>

  <div class={COMPOSER_ACTIONS_ROW_CLASS}>
    {#if confirm}
      <p class="min-w-0 flex-1 truncate px-2 text-[13px]">{m.voice_memos_discard_confirm()}</p>
      <button
        type="button"
        class="inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onclick={confirm.keep}
        {@attach focusOnMount}
      >
        {m.voice_memos_keep_recording()}
      </button>
      <button
        type="button"
        class="inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onclick={confirm.discard}
      >
        {m.voice_memos_discard_confirm_action()}
      </button>
    {:else}
      <button
        type="button"
        class={COMPOSER_ACTION_CLASS}
        aria-label={m.voice_memos_discard()}
        onclick={() => requestCancel("button")}
      >
        <X class="size-4" />
      </button>

      {#if phase === "capped"}
        <p class={cn(COMPOSER_HINT_CLASS, "flex-1 px-1 max-md:block")}>
          {m.voice_memos_cap_reached()}
        </p>
      {/if}

      {#if trouble}
        <button
          type="button"
          class="ml-auto inline-flex h-8 shrink-0 items-center rounded-full border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onclick={strip.retry}
        >
          {m.common_actions_try_again()}
        </button>
      {:else}
        <div class="ml-auto flex shrink-0 items-center gap-1">
          {#if phase === "recording" || phase === "paused"}
            <button
              type="button"
              class={COMPOSER_ACTION_CLASS}
              aria-label={phase === "recording" ? m.voice_memos_pause() : m.voice_memos_resume()}
              onclick={togglePause}
            >
              {#if phase === "recording"}
                <Pause class="size-4" />
              {:else}
                <Play class="size-4" />
              {/if}
            </button>
          {/if}
          <button
            type="button"
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-500/70 text-white transition-colors hover:bg-brand-500 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none max-md:size-9"
            aria-label={m.voice_memos_send()}
            aria-busy={busy}
            aria-disabled={busy}
            disabled={!(sendable || busy)}
            onclick={send}
          >
            {#if busy}
              <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
            {:else}
              <ArrowUp class="size-4" />
            {/if}
          </button>
        </div>
      {/if}
    {/if}
  </div>
</fieldset>

<style>
  .voice-live-dot[data-live] {
    animation: voice-live-dot 1.2s ease-in-out infinite;
  }

  @keyframes voice-live-dot {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .voice-live-dot[data-live] {
      animation: none;
    }
  }
</style>
