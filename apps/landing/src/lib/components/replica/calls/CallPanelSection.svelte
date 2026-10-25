<script lang="ts">
  import type { Snippet } from "svelte";
  import { EASE_OUT, revealRows } from "$lib/components/replica/base/motion";

  interface Props {
    title: string;
    progress: number;
    target?: string;
    children: Snippet;
  }

  const { title, progress, target, children }: Props = $props();

  const grow = $derived(EASE_OUT(progress));
</script>

<div class="grid min-w-0" style:grid-template-rows={revealRows(grow)}>
  <div class={["min-h-0 min-w-0", grow < 1 && "overflow-hidden"]}>
    <section class="flex flex-col gap-2.5 pb-6" style:opacity={grow} data-demo={target}>
      <h3 class="text-[13px] font-medium leading-snug text-muted-foreground">{title}</h3>
      <ul class="-mx-2 flex flex-col">
        {@render children()}
      </ul>
    </section>
  </div>
</div>
