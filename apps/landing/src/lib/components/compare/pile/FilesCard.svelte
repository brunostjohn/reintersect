<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { files } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="files" {index}>
  <div class="flex items-center gap-2 border-b border-border/70 px-3 py-2 text-[12px]">
    <Icon id="git-branch" size={13} class="text-muted-foreground" />
    <span class="font-semibold">{files.title}</span>
    <span
      class="ml-auto flex size-4 items-center justify-center rounded-full bg-[#2f6feb] text-[10px] font-semibold leading-none tabular-nums text-white"
      >{files.changes.length}</span
    >
  </div>
  <div class="px-3 pb-3 pt-2">
    <p class="truncate rounded border border-[#2f6feb]/60 px-2 py-1 text-[12px]">{files.commit}</p>
    <p class="mt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      {files.label}
    </p>
    <ul class="mt-1 grid gap-0.5 font-mono text-[11px]">
      {#each files.changes as change (change.path)}
        <li class="flex min-w-0 items-center gap-2">
          <Icon id="file-text" size={11} class="shrink-0 text-muted-foreground" />
          <span class="truncate">{change.path}</span>
          <span class="ml-auto shrink-0 text-[#3fb950]">{change.added}</span>
          <span class="shrink-0 text-[#f85149]">{change.removed}</span>
          <span class="shrink-0 font-semibold text-[#e2b340]">M</span>
        </li>
      {/each}
    </ul>
    <div
      class="mt-2 overflow-hidden rounded border border-border/70 font-mono text-[11px] leading-[1.6]"
    >
      <p class="border-b border-border/70 px-2 py-0.5 text-muted-foreground">{files.diffFile}</p>
      <p class="truncate bg-[#f85149]/15 px-2 text-[#ffa198]">{files.removedLine}</p>
      <p class="truncate bg-[#3fb950]/15 px-2 text-[#7ee2a8]">{files.addedLine}</p>
    </div>
  </div>
</PileCard>
