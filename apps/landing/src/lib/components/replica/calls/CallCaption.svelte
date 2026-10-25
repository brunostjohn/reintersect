<script lang="ts">
  import type { StoryCallLine } from "$lib/story/types";
  import { clamp01, EASE_OUT, revealRows } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";

  interface Props {
    line: StoryCallLine;
    progress: number;
    emerge: number;
  }

  const { line, progress, emerge }: Props = $props();

  const rise = $derived(EASE_OUT(emerge));
  const shown = $derived(Math.round(clamp01(progress) * line.text.length));
  const typing = $derived(shown < line.text.length);
</script>

<div class="grid w-full max-w-xl" style:grid-template-rows={revealRows(rise)}>
  <div class={["flex min-h-0 flex-col justify-end", rise < 1 && "overflow-hidden"]}>
    <section
      class="pointer-events-none flex w-full max-w-xl flex-col gap-0.5 rounded-xl border border-card-foreground/15 bg-primary-foreground/90 px-4 pb-2.5 pt-2 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      style:opacity={Math.min(rise * 2, 1)}
      data-demo={TARGETS.callCaption}
    >
      <span class="truncate text-[12px] font-medium leading-4 text-muted-foreground">
        {PEOPLE[line.person].name}
      </span>

      <p
        class="flex max-h-12 flex-col justify-end overflow-hidden text-base leading-6 [overflow-wrap:anywhere]"
      >
        {#if typing}
          <span class="caption-reveal" data-shown={line.text.slice(0, shown)}
            >{line.text.slice(shown)}</span
          >
        {:else}
          <span>{line.text}</span>
        {/if}
      </p>
    </section>
  </div>
</div>

<style>
  .caption-reveal {
    visibility: hidden;
  }

  .caption-reveal::before {
    content: attr(data-shown);
    visibility: visible;
  }
</style>
