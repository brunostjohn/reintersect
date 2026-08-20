<script lang="ts">
  import { syncShimmerPhase } from "@reintersect/ui";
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
            class="shimmer col-start-1 row-start-1 text-muted-foreground"
            {@attach syncShimmerPhase}
          >
            {phrase}
          </span>
        {/key}
      </div>
    </div>
  </StaggeredShow>
</div>
