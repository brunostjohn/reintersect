<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { BurstStep, BurstVariation } from "./reactionBursts.ts";
  import type { VideoMarker, VideoReactionEmoji, VideoReactionEmojiResolver } from "./types.ts";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { CustomEmojiImage } from "#lib/components/emojiPicker/customEmojiImage.js";
  import { cn } from "#lib/utils.js";
  import { advanceBursts, burstDelayMs, burstVariation } from "./reactionBursts.ts";

  interface Props {
    markers: ReadonlyArray<VideoMarker>;
    currentTimeMs: number;
    playing: boolean;
    resolveEmoji?: VideoReactionEmojiResolver;
    maxInFlight?: number;
    class?: string;
  }

  interface Burst extends BurstVariation {
    key: string;
    emoji: VideoReactionEmoji;
    delayMs: number;
  }

  const BURST_FALLBACK_GRACE_MS = 300;

  const {
    markers,
    currentTimeMs,
    playing,
    resolveEmoji = (reactionKey) => ({ kind: "unicode", value: reactionKey }),
    maxInFlight = 10,
    class: className,
  }: Props = $props();

  let step = $state.raw<BurstStep>({
    firedIds: new Set(),
    previousTimeMs: untrack(() => currentTimeMs),
  });
  let spawned = $state(0);
  let bursts = $state.raw<ReadonlyArray<Burst>>([]);

  const spawn = (created: ReadonlyArray<Burst>) => {
    spawned += created.length;
    bursts = Array.takeRight([...bursts, ...created], maxInFlight);
  };

  const spawnFired = (fired: ReadonlyArray<VideoMarker>) => {
    const firedAtMs = performance.now();

    spawn(
      Array.map(
        fired,
        (marker, index): Burst => ({
          key: `${marker.id}:${firedAtMs}`,
          emoji: resolveEmoji(marker.emoji),
          delayMs: burstDelayMs(index, spawned + index),
          ...burstVariation(spawned + index),
        }),
      ),
    );
  };

  $effect(() => {
    const result = advanceBursts({
      markers,
      step: untrack(() => step),
      currentTimeMs,
      playing,
    });

    step = result.next;

    if (result.fired.length > 0) untrack(() => spawnFired(result.fired));
  });

  export const fire = (emoji: VideoReactionEmoji) => {
    spawn([
      {
        key: `fire:${spawned}:${performance.now()}`,
        emoji,
        delayMs: 0,
        ...burstVariation(spawned),
      },
    ]);
  };

  const remove = (key: string) => {
    bursts = Array.filter(bursts, (burst) => burst.key !== key);
  };

  const expire =
    (burst: Burst): Attachment =>
    () => {
      const timer = setTimeout(
        () => remove(burst.key),
        burst.durationMs + burst.delayMs + BURST_FALLBACK_GRACE_MS,
      );

      return () => clearTimeout(timer);
    };
</script>

{#if markers.length > 0 || bursts.length > 0}
  <div
    class={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    aria-hidden="true"
  >
    <div class="absolute bottom-[calc(var(--video-chrome-height,52px)+10px)] right-3 h-0 w-10">
      {#each bursts as burst (burst.key)}
        <span
          class="video-burst absolute bottom-0 right-0 leading-none"
          style:font-size="{burst.sizePx}px"
          style:--burst-duration="{burst.durationMs}ms"
          style:--burst-delay="{burst.delayMs}ms"
          style:--burst-x="{burst.startXPx}px"
          style:--burst-amplitude="{burst.amplitudePx}px"
          style:--burst-phase="{burst.phaseMs}ms"
          style:--burst-tilt="{burst.tiltDeg}deg"
          onanimationend={(event) => {
            if (
              event.target === event.currentTarget &&
              event.animationName.endsWith("video-burst-rise")
            ) {
              remove(burst.key);
            }
          }}
          {@attach expire(burst)}
        >
          <span class="video-burst-sway">
            <span class="video-burst-pop">
              {#if burst.emoji.kind === "image"}
                <CustomEmojiImage
                  src={burst.emoji.src}
                  srcset={burst.emoji.srcset}
                  sizes="{burst.sizePx}px"
                  name={burst.emoji.name}
                  muted={burst.emoji.muted}
                  style="--emoji-size: {burst.sizePx}px; vertical-align: 0"
                />
              {:else}
                {burst.emoji.value}
              {/if}
            </span>
          </span>
        </span>
      {/each}
    </div>
  </div>
{/if}

<style>
  .video-burst {
    will-change: transform, opacity;
    animation: video-burst-rise var(--burst-duration) linear var(--burst-delay) both;
  }

  .video-burst-sway,
  .video-burst-pop {
    display: inline-block;
    will-change: transform;
  }

  .video-burst-sway {
    animation: video-burst-sway calc(var(--burst-duration) / 3) ease-in-out
      calc(var(--burst-delay) - var(--burst-phase)) infinite alternate;
  }

  .video-burst-pop {
    animation: video-burst-pop 420ms cubic-bezier(0.34, 1.45, 0.64, 1) var(--burst-delay) both;
  }

  @keyframes video-burst-rise {
    0% {
      opacity: 0;
      transform: translate(var(--burst-x), 0);
      animation-timing-function: cubic-bezier(0.2, 0.55, 0.4, 1);
    }

    10% {
      opacity: 1;
      animation-timing-function: linear;
    }

    72% {
      opacity: 1;
      animation-timing-function: cubic-bezier(0.4, 0, 1, 1);
    }

    100% {
      opacity: 0;
      transform: translate(var(--burst-x), -150px);
    }
  }

  @keyframes video-burst-sway {
    from {
      transform: translateX(calc(var(--burst-amplitude) * -1));
    }

    to {
      transform: translateX(var(--burst-amplitude));
    }
  }

  @keyframes video-burst-pop {
    from {
      transform: scale(0.55) rotate(var(--burst-tilt));
    }

    to {
      transform: scale(1) rotate(var(--burst-tilt));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .video-burst {
      animation: video-burst-still 900ms ease-out var(--burst-delay) both;
      transform: translate(var(--burst-x), 0);
    }

    .video-burst-sway,
    .video-burst-pop {
      animation: none;
    }
  }

  @keyframes video-burst-still {
    0% {
      opacity: 0;
    }

    20% {
      opacity: 1;
    }

    100% {
      opacity: 0;
    }
  }
</style>
