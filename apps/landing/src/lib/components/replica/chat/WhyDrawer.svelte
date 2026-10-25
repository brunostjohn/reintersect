<script lang="ts">
  import type { WhyDisplay } from "$lib/components/replica/types";
  import type { StoryPhase } from "$lib/story/types";
  import { EASE_OUT } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import WhyCard from "./WhyCard.svelte";

  interface Props {
    display: WhyDisplay;
    phase: StoryPhase;
  }

  const { display, phase }: Props = $props();

  const eased = $derived(EASE_OUT(display.progress));
</script>

<div class="pointer-events-none absolute inset-0 z-40 overflow-clip" data-why-drawer="">
  <div class="absolute inset-0 bg-black/80" style:opacity={eased}></div>

  <div
    class="absolute inset-x-0 bottom-0 flex flex-col overflow-clip rounded-t-2xl bg-background text-primary"
    style:transform={eased < 1 ? `translateY(${(1 - eased) * 100}%)` : undefined}
    data-demo={TARGETS.why}
  >
    <div class="mx-auto mt-4 h-2 w-[100px] shrink-0 rounded-full bg-muted"></div>
    <div class="px-2 pb-6 pt-2">
      <WhyCard why={display.why} {phase} />
    </div>
  </div>
</div>
