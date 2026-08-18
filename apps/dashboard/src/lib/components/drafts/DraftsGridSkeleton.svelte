<script lang="ts">
  import DraftCardSkeleton from "$lib/components/drafts/DraftCardSkeleton.svelte";

  const SKELETON_SHAPES: Array<{
    titleWidth: string;
    lineWidths: [string, string, string, string];
  }> = [
    { titleWidth: "78%", lineWidths: ["100%", "92%", "84%", "70%"] },
    { titleWidth: "62%", lineWidths: ["100%", "88%", "92%", "70%"] },
    { titleWidth: "84%", lineWidths: ["97%", "92%", "84%", "88%"] },
    { titleWidth: "55%", lineWidths: ["100%", "84%", "70%", "62%"] },
  ];
</script>

<div class="grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2">
  {#each SKELETON_SHAPES as shape (shape.titleWidth)}
    <DraftCardSkeleton titleWidth={shape.titleWidth} lineWidths={shape.lineWidths} />
  {/each}
</div>
