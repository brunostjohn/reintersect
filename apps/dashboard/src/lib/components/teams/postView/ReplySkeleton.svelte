<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="mx-auto w-full max-w-screen-xl px-4 py-2 sm:px-6 lg:px-8">
  <div class="mx-auto flex flex-col rounded-lg border bg-muted/50">
    <div class="pb-4 pt-4">
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-1.5 px-4">
          <Skeleton class="size-6 shrink-0 rounded-full" />
          <Skeleton class="h-4 w-24" />
          <Skeleton class="h-3 w-14" />
        </div>
        <div class="mb-1 mt-1 px-4">
          <Skeleton class="h-4 w-full max-w-md" />
          <Skeleton class="mt-1.5 h-4 w-4/5 max-w-sm" />
        </div>
      </div>
    </div>
  </div>
</div>
