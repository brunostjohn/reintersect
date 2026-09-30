<script lang="ts">
  import type { SharedErrorView } from "$lib/errorCopy";
  import type { RecapProcessingStatus } from "$lib/recapEvents";
  import {
    MARK_DOT_RADIUS,
    MARK_DOTS,
    MARK_HEIGHT,
    MARK_RING_WIDTH,
    MARK_VIEW_BOX,
    MARK_WIDTH,
    MARK_WRITTEN_DOTS,
  } from "$lib/markDots";

  const MARK_VISUAL = {
    missing: "empty",
    skipped: "empty",
    notReady: "writing",
    failed: "slipped",
    unexpected: "slipped",
    writeFailed: "slipped",
  } as const satisfies Record<SharedErrorView, string>;

  const RING_CLASS = {
    empty: "stroke-muted-foreground/60",
    writing: "stroke-muted-foreground/35",
    slipped: "stroke-muted-foreground/25",
  } satisfies Record<(typeof MARK_VISUAL)[SharedErrorView], string>;

  const WRITTEN_BY_STATUS = {
    pending: 0,
    transcribing: 0,
    summarizing: MARK_WRITTEN_DOTS,
    ready: MARK_DOTS.length,
    failed: 0,
    skipped: 0,
  } satisfies Record<RecapProcessingStatus, number>;

  const DOT_DIAMETER = MARK_DOT_RADIUS * 2;

  const percent = (value: number, of: number) => `${(value / of) * 100}%`;

  const dots = MARK_DOTS.map((dot) => ({
    key: dot.key,
    left: percent(dot.x - MARK_DOT_RADIUS, MARK_WIDTH),
    top: percent(dot.y - MARK_DOT_RADIUS, MARK_HEIGHT),
    width: percent(DOT_DIAMETER, MARK_WIDTH),
    height: percent(DOT_DIAMETER, MARK_HEIGHT),
    slipX: percent(dot.slip.x, DOT_DIAMETER),
    slipY: percent(dot.slip.y, DOT_DIAMETER),
  }));

  interface Props {
    view: SharedErrorView;
    status: RecapProcessingStatus | null;
    aligned: boolean;
  }

  const { view, status, aligned }: Props = $props();

  const visual = $derived(MARK_VISUAL[view]);
  const written = $derived(status === null ? 0 : WRITTEN_BY_STATUS[status]);
  const dotClass = $derived(
    visual === "writing" ? "bg-brand-600 dark:bg-brand-300" : "bg-foreground",
  );
</script>

<div
  class="relative h-24 sm:h-32"
  aria-hidden="true"
  data-visual={visual}
  data-aligned={aligned}
  style:aspect-ratio="{MARK_WIDTH} / {MARK_HEIGHT}"
  style:--last={MARK_DOTS.length - 1}
>
  <svg class="absolute inset-0 size-full" viewBox={MARK_VIEW_BOX} focusable="false">
    {#each MARK_DOTS as dot (dot.key)}
      <circle
        class={RING_CLASS[visual]}
        cx={dot.x}
        cy={dot.y}
        r={MARK_DOT_RADIUS - MARK_RING_WIDTH / 2}
        fill="none"
        stroke-width={MARK_RING_WIDTH}
      />
    {/each}
  </svg>
  {#each dots as dot, index (dot.key)}
    <span
      class={["mark-dot", dotClass]}
      data-written={index < written}
      style:left={dot.left}
      style:top={dot.top}
      style:width={dot.width}
      style:height={dot.height}
      style:--i={index}
      style:--slip-x={dot.slipX}
      style:--slip-y={dot.slipY}
    ></span>
  {/each}
</div>

<style>
  .mark-dot {
    position: absolute;
    border-radius: 9999px;
    will-change: transform, opacity;
  }

  [data-visual="empty"] .mark-dot {
    opacity: 0;
    animation: mark-erase 560ms cubic-bezier(0.65, 0, 0.35, 1) backwards;
    animation-delay: calc(360ms + (var(--last) - var(--i)) * 90ms);
  }

  [data-visual="writing"] .mark-dot {
    opacity: 0;
    animation: mark-write 3.2s cubic-bezier(0.33, 1, 0.68, 1) infinite backwards;
    animation-delay: calc(var(--i) * 150ms);
  }

  [data-visual="writing"] .mark-dot[data-written="true"] {
    opacity: 1;
    animation: mark-settle 420ms cubic-bezier(0.33, 1, 0.68, 1) backwards;
    animation-delay: calc(var(--i) * 40ms);
  }

  [data-visual="slipped"] .mark-dot {
    transform: translate(var(--slip-x), var(--slip-y));
    transition: transform 640ms cubic-bezier(0.33, 1, 0.68, 1) calc(var(--i) * 24ms);
    animation: mark-slip 900ms cubic-bezier(0.65, 0, 0.35, 1) backwards;
    animation-delay: calc(420ms + var(--i) * 36ms);
  }

  [data-visual="slipped"][data-aligned="true"] .mark-dot {
    transform: translate(0, 0);
  }

  @keyframes mark-erase {
    from {
      opacity: 1;
      transform: scale(1);
    }

    to {
      opacity: 0;
      transform: scale(0.35);
    }
  }

  @keyframes mark-write {
    0% {
      opacity: 0;
      transform: scale(0.35);
    }

    14%,
    58% {
      opacity: 1;
      transform: scale(1);
    }

    76%,
    100% {
      opacity: 0;
      transform: scale(1);
    }
  }

  @keyframes mark-settle {
    from {
      opacity: 0.4;
      transform: scale(0.6);
    }
  }

  @keyframes mark-slip {
    from {
      transform: translate(0, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mark-dot {
      animation: none !important;
      transition: none !important;
      will-change: auto;
    }
  }
</style>
