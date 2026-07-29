<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  const rows = [
    { id: "first", titleWidth: "w-2/3" },
    { id: "second", titleWidth: "w-1/2" },
    { id: "third", titleWidth: "w-3/4" },
    { id: "fourth", titleWidth: "w-2/5" },
  ] as const;
</script>

<div role="status" aria-label="Searching">
  <StaggeredShow delay={400}>
    <div class="mt-2 space-y-1" data-testid="search-results-skeleton" aria-hidden="true">
      {#each rows as row (row.id)}
        <div class="flex items-center gap-3 px-2 py-3">
          <Skeleton class="size-5 shrink-0 rounded-full" />
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-3 w-20" />
            <Skeleton class="h-4 max-w-xl {row.titleWidth}" />
          </div>
        </div>
      {/each}
    </div>
  </StaggeredShow>
</div>
