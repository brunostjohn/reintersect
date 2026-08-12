<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  interface Props {
    class?: string;
  }

  const { class: className = "min-h-48" }: Props = $props();

  const phrases = [
    "Finding the interesting overlaps",
    "Drawing the circles closer",
    "Making the invisible links visible",
    "Gathering thoughts at the crossroads",
    "Lighting up the intersections",
    "Checking the welcome mat",
  ];

  const phraseIntervalMs = 3000;

  let phrase = $state(phrases[0] ?? "");

  onMount(() => {
    let nextPhraseIndex = 1;

    const interval = setInterval(() => {
      phrase = phrases[nextPhraseIndex] ?? "";
      nextPhraseIndex = (nextPhraseIndex + 1) % phrases.length;
    }, phraseIntervalMs);

    return () => {
      clearInterval(interval);
    };
  });
</script>

<div class={`flex w-full items-center justify-center bg-background ${className}`}>
  <StaggeredShow delay={500}>
    <div class="flex flex-col items-center gap-5 text-center">
      <LogoOnly class="h-10 w-fit" />
      <div
        class="grid h-6 text-sm font-medium tracking-tight"
        aria-live="polite"
        aria-atomic="true"
      >
        {#key phrase}
          <span
            transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}
            class="t-shimmer col-start-1 row-start-1"
            data-text={phrase}
          >
            {phrase}
          </span>
        {/key}
      </div>
    </div>
  </StaggeredShow>
</div>

<style>
  :global(:root) {
    --shimmer-dur: 2000ms;
    --shimmer-base: hsl(var(--muted-foreground));
    --shimmer-highlight: hsl(var(--foreground));
    --shimmer-band: 400%;
    --shimmer-ease: linear;
  }

  .t-shimmer {
    position: relative;
    display: inline-block;
    color: var(--shimmer-base);
  }

  .t-shimmer::before {
    position: absolute;
    inset: 0;
    color: transparent;
    pointer-events: none;
    content: attr(data-text);
    background-image: linear-gradient(
      90deg,
      transparent 0%,
      transparent 40%,
      var(--shimmer-highlight) 50%,
      transparent 60%,
      transparent 100%
    );
    background-repeat: no-repeat;
    background-size: var(--shimmer-band) 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: t-shimmer var(--shimmer-dur) var(--shimmer-ease) infinite;
  }

  @keyframes t-shimmer {
    0% {
      background-position: 100% 0;
    }

    100% {
      background-position: 0% 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .t-shimmer::before {
      animation: none;
    }
  }
</style>
