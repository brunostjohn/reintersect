<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    count?: number;
  }

  const { count = 6 }: Props = $props();

  const rows = $derived(Array.from({ length: count }, (_, index) => index));
</script>

<div class="flex flex-col gap-0.5" aria-hidden="true">
  {#each rows as row (row)}
    <div
      class="grid h-[54px] grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-2.5 py-2"
    >
      <Skeleton class="size-3.5 rounded-full" />
      <Skeleton class="h-3.5 w-3/5" />
      <Skeleton class="h-3 w-8" />
      <Skeleton class="col-span-2 col-start-2 h-3 w-2/5" />
    </div>
  {/each}
</div>
