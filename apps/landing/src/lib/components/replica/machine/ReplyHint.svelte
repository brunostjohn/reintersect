<script module lang="ts">
  import type { LucideIconId } from "$lib/components/Icon.svelte";
  import type { HintSourceGlyph } from "$lib/story/types";

  const SOURCE_CLASS =
    "-mx-1.5 grid w-full min-w-0 max-w-full grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-2 rounded-md px-1.5 py-0.5 text-xs leading-5 text-muted-foreground";

  const SOURCE_GLYPHS: Record<HintSourceGlyph, LucideIconId> = {
    message: "message-circle",
    decision: "gavel",
    call: "phone",
    memory: "brain",
  };
</script>

<script lang="ts">
  import type { StoryHint } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { growRows, revealStyle } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    hint: StoryHint;
    progress: number;
    highlight?: number;
    clamped?: boolean;
    class?: string;
  }

  const { hint, progress, highlight = 0, clamped = false, class: className }: Props = $props();

  const settled = $derived(progress >= 1);
</script>

<div class={["grid", className]} style:grid-template-rows={growRows(progress)}>
  <div class={["min-h-0", !settled && "overflow-hidden"]}>
    <section
      class="relative isolate flow-root w-full min-w-0 max-w-full pl-5 text-[13px] leading-5"
      style={revealStyle({ progress, rise: 4, blur: 3 })}
      data-demo={TARGETS.hint}
    >
      {#if highlight > 0}
        <span
          aria-hidden="true"
          class="pointer-events-none absolute -inset-x-2 -inset-y-1 -z-10 rounded-md bg-[#773aed]/[0.09] dark:bg-[#a48bfa]/[0.12]"
          style:opacity={highlight}
        ></span>
      {/if}

      <span
        class="absolute -top-1 left-0 h-3.5 w-3.5 rounded-bl-md border-b-[1.5px] border-l-[1.5px] border-muted-foreground/30"
      ></span>

      <span
        class="relative float-right -mr-1 ml-2 flex size-5 items-center justify-center rounded-full text-muted-foreground/70"
      >
        <Icon id="x" size={14} class="size-3.5" />
      </span>

      <p class="line-clamp-2 break-words text-pretty text-muted-foreground">{hint.answer}</p>

      <div class="clear-both mt-1 flex min-w-0 flex-col items-start">
        <ul class="flex w-full min-w-0 max-w-full flex-col">
          {#each hint.sources as source, index (source.target)}
            <li class="flex w-full min-w-0 max-w-full">
              <span class={SOURCE_CLASS} data-demo={index === 0 ? TARGETS.hintSource : undefined}>
                <Icon
                  id={SOURCE_GLYPHS[source.glyph]}
                  size={14}
                  class={["mt-0.5 size-3.5 shrink-0", source.glyph === "decision" && "text-emerald-400"]}
                />
                <span class="line-clamp-2 min-w-0 break-words">{source.label}</span>
              </span>
            </li>
          {/each}
        </ul>

        {#if clamped}
          <span class="rounded-sm text-xs font-medium leading-5 text-muted-foreground"
            >Show more</span
          >
        {/if}
      </div>
    </section>
  </div>
</div>
