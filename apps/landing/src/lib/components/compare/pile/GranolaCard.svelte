<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import GranolaGlyph from "$lib/components/integrations/GranolaGlyph.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { granola } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="granola" {index}>
  <div class="px-3 pb-3 pt-2.5">
    <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
      <span class="flex items-center gap-1.5">
        <GranolaGlyph class="size-3" />
        {granola.folder}
      </span>
      <span class="ml-auto flex items-center gap-2 text-muted-foreground/70">
        <span class="inline-flex items-center gap-1"
          ><Icon id="calendar" size={11} />{granola.date}</span
        >
        <span>{granola.duration}</span>
      </span>
    </div>
    <p class="mt-1.5 text-[15px] font-medium leading-[1.3]">{granola.title}</p>
    <ul class="mt-1.5 grid gap-0.5 text-[13px] leading-[1.45] text-muted-foreground">
      {#each granola.lines as line (line.id)}
        <li class="flex items-start gap-1.5">
          <span class="mt-[0.6em] size-[3px] shrink-0 rounded-full bg-current opacity-70"></span>
          <span class="min-w-0">{line.text}</span>
        </li>
      {/each}
    </ul>
    <p class="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground/80">
      <Icon id="lock" size={11} />
      {granola.sharing}
    </p>
  </div>
</PileCard>
