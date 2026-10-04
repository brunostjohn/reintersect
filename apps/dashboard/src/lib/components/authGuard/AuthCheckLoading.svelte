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
    m.auth_loading_phrase_7(),
    m.auth_loading_phrase_8(),
    m.auth_loading_phrase_9(),
    m.auth_loading_phrase_10(),
    m.auth_loading_phrase_11(),
    m.auth_loading_phrase_12(),
    m.auth_loading_phrase_13(),
    m.auth_loading_phrase_14(),
    m.auth_loading_phrase_15(),
    m.auth_loading_phrase_16(),
    m.auth_loading_phrase_17(),
    m.auth_loading_phrase_18(),
  ];

  const phraseIntervalMs = 3000;

  let phraseIndex = $state(Math.floor(Math.random() * phrases.length));
  const phrase = $derived(phrases[phraseIndex] ?? "");

  onMount(() => {
    const interval = setInterval(() => {
      phraseIndex = (phraseIndex + 1) % phrases.length;
    }, phraseIntervalMs);

    return () => {
      clearInterval(interval);
    };
  });
</script>

<div class={`flex w-full items-center justify-center bg-background ${className}`}>
  <StaggeredShow {delay}>
    <div class="flex flex-col items-center gap-5 text-center">
      <LogoOnly class="h-10" />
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
