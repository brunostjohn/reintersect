<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  const ROWS = [
    { title: "w-52", line: "w-72" },
    { title: "w-40", line: "w-80" },
    { title: "w-60", line: "w-64" },
    { title: "w-36", line: "w-72" },
    { title: "w-48", line: "w-56" },
    { title: "w-56", line: "w-80" },
  ] as const;
</script>

<div aria-hidden="true" data-stories-skeleton="">
  <div class="flex h-8 items-end px-3 pb-1.5">
    <Skeleton class="h-3 w-16" />
  </div>
  {#each ROWS as row, index (index)}
    <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2 pr-11 pl-3">
      <div class="flex h-5 min-w-0 items-center gap-1.5">
        <Skeleton class="size-4 shrink-0 rounded-full" />
        <Skeleton class="h-3.5 max-w-full {row.title}" />
      </div>
      <div class="row-span-2 flex items-center gap-2">
        <Skeleton class="h-3 w-16" />
        <Skeleton class="h-3 w-6" />
      </div>
      <div class="flex h-5 min-w-0 items-center">
        <Skeleton class="h-3 max-w-full {row.line}" />
      </div>
    </div>
  {/each}
</div>
