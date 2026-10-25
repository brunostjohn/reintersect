<script module lang="ts">
  const FLAT_BAR_COUNT = 48;

  const QUIET_BAR = 0.12;

  const KEY_STEP_MS = 5000;
</script>

<script lang="ts">
  import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
  import type { VoiceMemoPlayback } from "./voiceMemoPlayback.svelte";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import { m } from "@reintersect/copy/messages";
  import { attachmentFileUrl } from "@reintersect/tiptap-svelte";
  import { cn, Dropdown } from "@reintersect/ui";
  import { formatClock } from "@reintersect/voice";
  import { Array } from "effect";
  import { VOICE_MEMO_SPEEDS } from "./voiceMemoPlayback.svelte";

  interface Props {
    attrs: VoiceMemoAttrs;
    playback: VoiceMemoPlayback;
    src?: string;
    class?: string;
  }

  const { attrs, playback, src, class: className }: Props = $props();

  let scrubbing = $state(false);

  const bars = $derived(
    attrs.peaks.length > 0
      ? Array.map(attrs.peaks, (peak) => Math.max(QUIET_BAR, peak))
      : Array.makeBy(FLAT_BAR_COUNT, () => QUIET_BAR),
  );
  const started = $derived(playback.playing || playback.currentMs > 0);
  const shownMs = $derived(started ? playback.currentMs : attrs.durationMs);
  const remaining = $derived(`${((1 - playback.progress) * 100).toFixed(2)}%`);
  const source = $derived(src ?? attachmentFileUrl({ fileUploadId: attrs.id }));

  const seekTo = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;

    playback.seek(ratio * attrs.durationMs);
  };

  const startScrub = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.button !== 0) return;

    scrubbing = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    seekTo(event);
  };

  const scrub = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (scrubbing) seekTo(event);
  };

  const endScrub = () => {
    scrubbing = false;
  };

  const stepWith = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") playback.seek(playback.currentMs + KEY_STEP_MS);
    else if (event.key === "ArrowLeft") playback.seek(playback.currentMs - KEY_STEP_MS);
    else if (event.key === "Home") playback.seek(0);
    else if (event.key === "End") playback.seek(attrs.durationMs);
    else return;

    event.preventDefault();
  };
</script>

{#snippet waveform(className: string)}
  <span
    class={cn("absolute inset-0 flex items-center justify-between gap-px sm:gap-[2px]", className)}
  >
    {#each bars as peak, index (index)}
      <span
        class="h-full min-w-px max-w-[3px] flex-1 rounded-full bg-current"
        style:transform="scaleY({peak})"
      ></span>
    {/each}
  </span>
{/snippet}

<div
  class={cn(
    "flex h-11 w-full max-w-md items-center gap-2 rounded-xl border border-border/70 bg-muted/45 py-1.5 pr-2 pl-1.5",
    className,
  )}
  style:--voice-remaining={remaining}
  data-voice-memo-player=""
>
  <!-- biome-ignore lint/a11y/useMediaCaption: a voice memo's transcript is rendered beside the player -->
  <audio preload="none" src={source} {@attach playback.attach}></audio>

  <button
    type="button"
    class="grid size-8 shrink-0 place-items-center rounded-full bg-background text-foreground shadow-sm transition-colors hover:bg-background/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    aria-label={playback.playing ? m.voice_memos_pause_playback() : m.voice_memos_play()}
    onclick={playback.toggle}
  >
    {#if playback.playing}
      <Pause class="size-3.5 fill-current" />
    {:else}
      <Play class="size-3.5 translate-x-px fill-current" />
    {/if}
  </button>

  <div
    role="slider"
    tabindex="0"
    aria-label={m.voice_memos_position_label()}
    aria-valuemin={0}
    aria-valuemax={Math.round(attrs.durationMs / 1000)}
    aria-valuenow={Math.round(playback.currentMs / 1000)}
    aria-valuetext={m.voice_memos_position({
      current: formatClock(playback.currentMs),
      total: formatClock(attrs.durationMs),
    })}
    class="relative h-6 min-w-0 flex-1 cursor-pointer touch-none overflow-hidden rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    onpointerdown={startScrub}
    onpointermove={scrub}
    onpointerup={endScrub}
    onpointercancel={endScrub}
    onkeydown={stepWith}
  >
    {@render waveform("text-muted-foreground/45")}
    {@render waveform("text-foreground [clip-path:inset(0_var(--voice-remaining)_0_0)]")}
  </div>

  <span
    class="min-w-9 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums"
    aria-hidden="true"
  >
    {formatClock(shownMs)}
  </span>

  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md pr-1 pl-1.5 text-[11px] font-medium text-muted-foreground tabular-nums transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted data-[state=open]:text-foreground"
          aria-label={m.voice_memos_speed_label({ speed: String(playback.speed) })}
          data-voice-memo-speed=""
        >
          {m.voice_memos_speed_value({ speed: String(playback.speed) })}
          <ChevronDown class="size-3" aria-hidden="true" />
        </button>
      {/snippet}
    </Dropdown.Trigger>

    <Dropdown.Content align="end" sideOffset={6} class="min-w-24">
      <Dropdown.RadioGroup value={String(playback.speed)}>
        <Dropdown.GroupHeading>{m.voice_memos_speed_heading()}</Dropdown.GroupHeading>
        {#each VOICE_MEMO_SPEEDS as speed (speed)}
          <Dropdown.RadioItem
            value={String(speed)}
            class="gap-4 tabular-nums"
            onSelect={() => playback.setSpeed(speed)}
          >
            {m.voice_memos_speed_value({ speed: String(speed) })}
          </Dropdown.RadioItem>
        {/each}
      </Dropdown.RadioGroup>
    </Dropdown.Content>
  </Dropdown.Root>
</div>
