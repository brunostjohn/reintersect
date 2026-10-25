<script lang="ts">
  import type { WhyDisplay } from "$lib/components/replica/types";
  import type { StoryPhase } from "$lib/story/types";
  import { EASE_OUT, lerp } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import WhyCard from "./WhyCard.svelte";

  interface Props {
    display: WhyDisplay;
    phase: StoryPhase;
    align: "start" | "end";
  }

  const { display, phase, align }: Props = $props();

  const eased = $derived(EASE_OUT(display.progress));
  const motion = $derived(
    `opacity: ${eased}; transform: translateY(${lerp([-8, 0], eased)}px) scale(${lerp([0.95, 1], eased)});`,
  );
</script>

<div
  class={[
    "absolute z-30 mt-3 w-[296px] rounded-xl border border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
    align === "start" ? "left-0 origin-top-left" : "right-0 origin-top-right",
  ]}
  style:top="calc(100% + 6px)"
  style={motion}
  data-demo={TARGETS.why}
>
  <WhyCard why={display.why} {phase} />
</div>
