<script lang="ts">
  import { onMount, tick } from "svelte";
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
  const textSwapDurationMs = 150;

  let phrase = $state(phrases[0] ?? "");
  let phraseElement = $state<HTMLSpanElement>();

  onMount(() => {
    let nextPhraseIndex = 1;
    let enterTimeout: ReturnType<typeof setTimeout> | undefined;

    const advancePhrase = async (element: HTMLSpanElement) => {
      phrase = phrases[nextPhraseIndex] ?? "";
      nextPhraseIndex = (nextPhraseIndex + 1) % phrases.length;

      await tick();

      element.classList.remove("is-exit");
      element.classList.add("is-enter-start");
      element.classList.remove("is-enter-start");
    };

    const swapPhrase = () => {
      const element = phraseElement;

      if (!element) return;

      element.classList.add("is-exit");
      enterTimeout = setTimeout(() => {
        void advancePhrase(element);
      }, textSwapDurationMs);
    };

    const interval = setInterval(() => {
      swapPhrase();
    }, phraseIntervalMs);

    return () => {
      clearInterval(interval);
      if (enterTimeout) clearTimeout(enterTimeout);
    };
  });
</script>

<div class={`flex w-full items-center justify-center bg-background ${className}`}>
  <StaggeredShow delay={500}>
    <div class="flex flex-col items-center gap-5 text-center">
      <LogoOnly class="h-10 w-fit" />
      <div class="h-6 text-sm font-medium tracking-tight" aria-live="polite" aria-atomic="true">
        <span bind:this={phraseElement} class="t-text-swap t-shimmer" data-text={phrase}>
          {phrase}
        </span>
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
    --text-swap-dur: 150ms;
    --text-swap-translate-y: 4px;
    --text-swap-blur: 2px;
    --text-swap-ease: ease-in-out;
  }

  .t-text-swap {
    display: inline-block;
    opacity: 1;
    filter: blur(0);
    transform: translateY(0);
    transition:
      transform var(--text-swap-dur) var(--text-swap-ease),
      filter var(--text-swap-dur) var(--text-swap-ease),
      opacity var(--text-swap-dur) var(--text-swap-ease);
    will-change: transform, filter, opacity;
  }

  .t-text-swap.is-exit {
    opacity: 0;
    filter: blur(var(--text-swap-blur));
    transform: translateY(calc(var(--text-swap-translate-y) * -1));
  }

  .t-text-swap.is-enter-start {
    opacity: 0;
    filter: blur(var(--text-swap-blur));
    transform: translateY(var(--text-swap-translate-y));
    transition: none;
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
    .t-text-swap {
      transition: none;
    }

    .t-shimmer::before {
      animation: none;
    }
  }
</style>
