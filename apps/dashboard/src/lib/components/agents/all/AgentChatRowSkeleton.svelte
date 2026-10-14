<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    titleWidth?: string;
  }

  const { titleWidth = "w-56" }: Props = $props();
</script>

<div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 pr-11 pl-3">
  <div class="flex min-w-0 items-center gap-1.5">
    <Skeleton class="size-3.5 shrink-0 rounded-full" />
    <Skeleton class="h-3.5 max-w-full {titleWidth}" />
  </div>
  <Skeleton class="row-span-2 h-3 w-6" />
  <Skeleton class="h-3 w-40 max-w-full" />
</div>
