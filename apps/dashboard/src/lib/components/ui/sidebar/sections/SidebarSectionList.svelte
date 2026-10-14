<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarSectionKey } from "$lib/preferences/types";
  import type { SectionDragPreview } from "./sectionSlots.ts";
  import { untrack } from "svelte";
  import { provideSidebarSectionDnd } from "./context";

  interface Props {
    section: Snippet<[SidebarSectionKey]>;
    fold?: boolean;
    preview?: SectionDragPreview;
  }

  const { section, fold = true, preview }: Props = $props();

  const dnd = provideSidebarSectionDnd(untrack(() => ({ fold, preview })));
</script>

<div class="flex flex-col gap-2" data-sidebar-sections="" {@attach dnd.list}>
  {#each dnd.order as key (key)}
    {@render section(key)}
  {/each}
</div>
<p class="sr-only" role="status" aria-live="polite">{dnd.announcement}</p>
