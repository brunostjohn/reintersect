<script lang="ts">
  import type { WhyDisplay } from "$lib/components/replica/types";
  import type { StoryPhase } from "$lib/story/types";
  import { materialiseStyle } from "$lib/components/replica/base/motion";
  import PhaseMorph from "$lib/components/replica/base/PhaseMorph.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import StatusWhy from "./StatusWhy.svelte";

  interface Props {
    messageId: string;
    title: string;
    phase: StoryPhase;
    from?: StoryPhase;
    phaseProgress?: number;
    placement: "header" | "line";
    progress: number;
    pressed?: boolean;
    hover?: number;
    why?: WhyDisplay | null;
  }

  const {
    messageId,
    title,
    phase,
    from = phase,
    phaseProgress = 1,
    placement,
    progress,
    pressed = false,
    hover = 0,
    why = null,
  }: Props = $props();

  const header = $derived(placement === "header");
  const hoverColor = $derived(
    hover > 0 && !pressed
      ? `color-mix(in srgb, hsl(var(--foreground)) ${hover * 100}%, hsl(var(--muted-foreground)))`
      : undefined,
  );
</script>

<span
  class={[
    "flex min-w-0 items-center gap-1.5",
    header ? "flex-1 basis-0 origin-left" : "max-w-[40%] shrink origin-right",
  ]}
  style={progress < 1 ? materialiseStyle(progress) : undefined}
  data-chat-tag={header ? "topic" : "line"}
>
  {#if header}
    <span aria-hidden="true" class="shrink-0 text-xs text-muted-foreground/60">·</span>
  {/if}

  <span
    class={[
      "relative inline-flex h-5 min-w-0 max-w-72 shrink items-center gap-1 rounded-sm text-xs font-medium leading-none",
      pressed ? "text-foreground" : "text-muted-foreground",
    ]}
    style:color={hoverColor}
    data-demo={TARGETS.tag(messageId)}
  >
    <span class="min-w-0 truncate leading-4">{title}</span>
  </span>

  <span
    class="relative inline-flex min-w-0 shrink-0 items-center gap-1 whitespace-nowrap rounded-sm text-xs leading-4 text-muted-foreground"
    data-demo={TARGETS.status(messageId)}
  >
    <PhaseMorph {from} to={phase} progress={phaseProgress} />

    {#if why}
      <StatusWhy display={why} {phase} align={header ? "start" : "end"} />
    {/if}
  </span>
</span>
