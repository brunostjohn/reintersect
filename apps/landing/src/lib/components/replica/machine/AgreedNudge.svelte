<script lang="ts">
  import type { NudgeDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import Shimmer from "$lib/components/replica/base/Shimmer.svelte";
  import { easeOut, revealStyle } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { CONVERSATIONS } from "$lib/story/fixtures";

  interface Props {
    display: NudgeDisplay;
    elapsedMs: number;
    class?: string;
  }

  const { display, elapsedMs, class: className }: Props = $props();

  const title = $derived(CONVERSATIONS[display.nudge.conversation].title);
  const exit = $derived(display.exit ?? 0);
  const sectionStyle = $derived(
    exit > 0
      ? `opacity: ${1 - exit}; transform: translate3d(0, ${exit * 8}px, 0) scale(${1 - exit * 0.03}); filter: blur(${exit * 6}px)`
      : revealStyle({ progress: display.progress, rise: 8, blur: 6, scale: 0.97 }),
  );
  const writing = $derived(display.phase === "writing" ? easeOut(display.writingProgress ?? 1) : 0);
  const actionsStyle = $derived(
    writing === 0
      ? undefined
      : `opacity: ${1 - writing}; transform: scale(${1 - writing * 0.03}); filter: blur(${writing * 2}px)`,
  );
</script>

<section
  class={["@container/agreed origin-bottom px-2 pb-1.5 pt-1 sm:px-4", className]}
  style={sectionStyle}
  data-demo={TARGETS.nudge}
>
  <div
    class="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-2xl border border-dashed border-border bg-background p-3 [@container_agreed_(min-width:34rem)]:grid-cols-[2.5rem_minmax(0,1fr)_auto] [@container_agreed_(min-width:34rem)]:content-center [@container_agreed_(min-width:34rem)]:gap-y-0.5"
  >
    <span
      class="flex size-10 items-center justify-center rounded-full bg-muted [@container_agreed_(min-width:34rem)]:row-span-2"
    >
      <Icon id="handshake" size={18} class="size-[18px] text-emerald-400" />
    </span>

    <div class="flex min-w-0 flex-col gap-0.5">
      <div class="flex h-5 min-w-0 items-center gap-1.5">
        <span class="truncate text-xs font-medium leading-4 text-muted-foreground"
          >Sounds agreed</span
        >
      </div>
      <span
        class="max-w-full self-start truncate rounded-sm text-start text-sm font-medium leading-5 text-foreground"
        >{title}</span
      >
    </div>

    <div
      class="col-span-2 flex min-h-10 min-w-0 items-start [@container_agreed_(min-width:34rem)]:col-span-1 [@container_agreed_(min-width:34rem)]:col-start-2 [@container_agreed_(min-width:34rem)]:min-h-0"
    >
      <span class="flex min-w-0 max-w-full rounded-sm text-start">
        <span class="block min-w-0 max-w-full text-pretty text-sm leading-5 text-muted-foreground">
          <span class="line-clamp-2">{display.nudge.statement}</span>
        </span>
      </span>
    </div>

    <div
      class="col-span-2 mt-1 grid h-8 min-w-0 items-center [@container_agreed_(min-width:34rem)]:col-span-1 [@container_agreed_(min-width:34rem)]:col-start-3 [@container_agreed_(min-width:34rem)]:row-span-2 [@container_agreed_(min-width:34rem)]:row-start-1 [@container_agreed_(min-width:34rem)]:ms-3 [@container_agreed_(min-width:34rem)]:mt-0"
    >
      <div
        class={[
          "col-start-1 row-start-1 flex origin-right items-center justify-end gap-1",
          writing >= 1 && "invisible",
        ]}
        style={actionsStyle}
      >
        <span
          class="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md px-3 text-[13px] font-medium text-muted-foreground"
          >Not yet</span
        >
        <span
          class="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground"
          data-demo={TARGETS.nudgeConfirm}
          >Make it a decision</span
        >
      </div>

      {#if writing > 0}
        <div
          class="col-start-1 row-start-1 flex h-8 min-w-0 items-center [@container_agreed_(min-width:34rem)]:justify-end"
          style:opacity={writing}
          style:filter={writing >= 1 ? undefined : `blur(${(1 - writing) * 3}px)`}
        >
          <span class="text-[13px] leading-5 text-muted-foreground">
            <Shimmer text="Writing the decision…" {elapsedMs} />
          </span>
        </div>
      {/if}
    </div>
  </div>
</section>
