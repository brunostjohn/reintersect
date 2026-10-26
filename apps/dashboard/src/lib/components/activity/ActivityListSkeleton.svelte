<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    count?: number;
  }

  const { count = 6 }: Props = $props();

  const SHAPES = [
    { title: "w-3/5", reason: "w-2/5", face: true, where: "w-16" },
    { title: "w-4/5", reason: "w-1/2", face: false, where: "w-12" },
    { title: "w-1/2", reason: "w-1/3", face: true, where: null },
    { title: "w-2/3", reason: "w-3/5", face: true, where: "w-20" },
  ];

  const rows = $derived(
    Array.from({ length: count }, (_, index) => ({ index, ...SHAPES[index % SHAPES.length] })),
  );
</script>

<div class="flex flex-col gap-0.5" aria-hidden="true" data-activity-list-skeleton="">
  {#each rows as row (row.index)}
    <div
      class="grid grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-2.5 py-2"
    >
      <span class="flex h-5 items-center justify-center">
        <Skeleton class="size-3.5 rounded-full" />
      </span>
      <span class="flex h-5 items-center">
        <Skeleton class="h-3 {row.title}" />
      </span>
      <span class="flex h-5 items-center justify-self-end">
        <Skeleton class="h-2.5 w-8" />
      </span>
      <span class="col-start-2 flex h-4 items-center gap-1.5">
        {#if row.face}
          <Skeleton class="size-3.5 shrink-0 rounded-full" />
        {/if}
        <Skeleton class="h-2.5 {row.reason}" />
      </span>
      <span class="col-start-3 flex h-4 items-center justify-self-end">
        {#if row.where}
          <Skeleton class="h-2.5 {row.where}" />
        {/if}
      </span>
    </div>
  {/each}
</div>
