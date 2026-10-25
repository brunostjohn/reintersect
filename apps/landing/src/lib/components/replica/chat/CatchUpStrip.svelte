<script module lang="ts">
  import type { StoryPhase } from "$lib/story/types";
  import { newCountLabel, waitingOnYouCountLabel } from "$lib/components/replica/base/chrome";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CATCH_UP } from "$lib/story/fixtures";

  interface LoopChip {
    readonly kind: "waitingOnYou" | "new";
    readonly phase: StoryPhase;
    readonly label: string;
    readonly target?: string;
  }

  const CHIPS: readonly LoopChip[] = [
    {
      kind: "waitingOnYou",
      phase: "waiting",
      label: waitingOnYouCountLabel(CATCH_UP.waitingOnYou),
      target: TARGETS.catchUpWaiting,
    },
    { kind: "new", phase: "discussing", label: newCountLabel(CATCH_UP.newCount) },
  ];
</script>

<script lang="ts">
  import type { CatchUpDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import Grow from "$lib/components/replica/base/Grow.svelte";
  import { EASE_OUT } from "$lib/components/replica/base/motion";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";

  interface Props {
    display: CatchUpDisplay;
  }

  const { display }: Props = $props();

  const opacity = $derived(EASE_OUT(display.progress));
</script>

<div class="relative z-20 shrink-0" data-loop-strip="" data-demo={TARGETS.catchUp}>
  <Grow progress={display.progress}>
    <div class="@container/loop-strip" style:opacity={opacity}>
      <div class="mx-auto flex w-full max-w-3xl items-center gap-1 px-3 pb-1 pt-2">
        <span
          class="shrink-0 px-1 text-xs text-muted-foreground [@container_loop-strip_(max-width:30rem)]:sr-only"
        >
          {CATCH_UP.since}
        </span>

        <div class="-my-0.5 flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden py-0.5">
          {#each CHIPS as chip (chip.kind)}
            {@const pressed = display.pressed === chip.kind}
            <span
              class={[
                "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium tabular-nums",
                pressed ? "bg-muted text-foreground" : "text-foreground/80",
              ]}
              data-loop-chip={chip.kind}
              data-demo={chip.target}
            >
              <PhaseGlyph phase={chip.phase} size={14} />
              {chip.label}
            </span>
          {/each}
        </div>

        <span
          class="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground"
        >
          <Icon id="x" size={14} />
        </span>
      </div>
    </div>
  </Grow>

  <div
    aria-hidden="true"
    class="pointer-events-none absolute inset-x-0 top-full z-10 h-10 bg-gradient-to-b from-[hsl(var(--background))] to-transparent"
    style:opacity={opacity}
    data-loop-strip-fade=""
  ></div>
</div>
