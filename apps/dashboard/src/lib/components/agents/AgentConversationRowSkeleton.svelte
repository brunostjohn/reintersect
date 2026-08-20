<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    titleWidth?: string;
  }

  const { titleWidth = "w-48" }: Props = $props();
</script>

<div class="flex h-14 items-center gap-3 px-4" aria-hidden="true">
  <Skeleton class="size-8 shrink-0 rounded-full" />

  <div class="min-w-0 flex-1 space-y-1.5">
    <Skeleton class="h-4 max-w-full {titleWidth}" />
    <Skeleton class="h-3 w-40 max-w-full" />
  </div>

  <Skeleton class="h-3 w-10 shrink-0" />
</div>
