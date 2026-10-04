<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { syncShimmerPhase } from "@reintersect/ui";
  import StaggeredShow from "@reintersect/ui/components/StaggeredShow";
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import LogoOnly from "$lib/components/LogoOnly.svelte";

  interface Props {
    class?: string;
    delay?: number;
  }

  const { class: className = "min-h-48", delay = 500 }: Props = $props();

  const phrases = [
    m.auth_loading_phrase_1(),
    m.auth_loading_phrase_2(),
    m.auth_loading_phrase_3(),
    m.auth_loading_phrase_4(),
    m.auth_loading_phrase_5(),
    m.auth_loading_phrase_6(),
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
  <StaggeredShow {delay}>
    <div class="flex flex-col items-center gap-5 text-center">
      <LogoOnly class="h-10 w-fit" />
      <div
        class="grid h-6 text-sm font-medium tracking-tight animate-in fade-in-0 duration-300 ease-out motion-reduce:animate-none"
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
