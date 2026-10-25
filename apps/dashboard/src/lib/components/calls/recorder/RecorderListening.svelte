<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { RecorderHearingState } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { Array } from "effect";

  interface Props {
    track: MediaStreamTrack | null;
    hearing: RecorderHearingState;
    onRetry?: () => void;
  }

  const { track, hearing, onRetry }: Props = $props();

  const COPY: Record<RecorderHearingState, { readonly title: string; readonly hint: string }> = {
    starting: { title: m.calls_room_starting(), hint: m.calls_room_starting_hint() },
    listening: { title: m.calls_room_listening(), hint: m.calls_room_listening_hint() },
    notListening: { title: m.calls_room_not_listening(), hint: m.calls_room_not_listening_hint() },
    paused: { title: m.calls_room_paused(), hint: m.calls_room_paused_hint() },
  };

  const BAR_COUNT = 24;
  const QUIET_BAR = 0.08;
  const LEVEL_GAIN = 4;
  const SAMPLE_EVERY_MS = 60;

  const bars = Array.makeBy(BAR_COUNT, (index) => index);

  const meter =
    (source: MediaStreamTrack | null): Attachment<HTMLElement> =>
    (node) => {
      if (source === null || typeof AudioContext === "undefined") return;

      const context = new AudioContext();
      const analyser = context.createAnalyser();
      const samples = new Float32Array(analyser.fftSize);
      const elements = Array.filter([...node.children], (child) => child instanceof HTMLElement);
      const levels = Array.makeBy(BAR_COUNT, () => QUIET_BAR);
      const state = { frame: 0, sampledAt: 0 };

      context.createMediaStreamSource(new MediaStream([source])).connect(analyser);

      const draw = (time: number) => {
        state.frame = requestAnimationFrame(draw);

        if (time - state.sampledAt < SAMPLE_EVERY_MS) return;

        state.sampledAt = time;
        analyser.getFloatTimeDomainData(samples);

        const power = samples.reduce((sum, sample) => sum + sample * sample, 0);

        levels.shift();
        levels.push(
          Math.max(QUIET_BAR, Math.min(1, Math.sqrt(power / samples.length) * LEVEL_GAIN)),
        );

        for (const [index, bar] of elements.entries()) {
          bar.style.transform = `scaleY(${levels[index] ?? QUIET_BAR})`;
        }
      };

      state.frame = requestAnimationFrame(draw);

      return () => {
        cancelAnimationFrame(state.frame);
        void context.close().catch(() => undefined);
      };
    };
</script>

<div
  class="flex flex-col items-center gap-4 px-6 text-center"
  data-recorder-listening=""
  data-hearing={hearing}
>
  <div
    class="flex h-10 items-center gap-1"
    role="img"
    aria-label={m.calls_room_mic_level()}
    {@attach meter(track)}
  >
    {#each bars as bar (bar)}
      <span
        class={cn(
          "h-10 w-1 origin-center rounded-full bg-foreground/60 will-change-transform transition-opacity duration-200 motion-reduce:transition-none",
          hearing !== "listening" && "opacity-40",
        )}
        style:transform="scaleY({QUIET_BAR})"
      ></span>
    {/each}
  </div>

  <div class="flex max-w-sm flex-col gap-1" role="status">
    <p class="text-sm font-medium">{COPY[hearing].title}</p>
    <p class="text-[13px] leading-5 text-muted-foreground [text-wrap:pretty]">
      {COPY[hearing].hint}
    </p>
  </div>

  {#if hearing === "notListening" && onRetry}
    <Button variant="outline" size="sm" class="h-8" onclick={onRetry}>
      {m.common_actions_try_again()}
    </Button>
  {/if}
</div>
