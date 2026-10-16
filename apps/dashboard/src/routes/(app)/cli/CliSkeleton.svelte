<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
</script>

<section class="flex flex-col gap-8" aria-busy="true" aria-label={m.apps_cli_loading()}>
  <div class="flex flex-col items-start gap-5">
    <Skeleton class="size-10 rounded-xl" />
    <div class="flex w-full flex-col gap-2">
      <Skeleton class="h-8 w-full max-w-sm" />
      <Skeleton class="h-4 w-64" />
    </div>
  </div>
  <div class="overflow-hidden rounded-xl border border-border/70">
    <div class="flex justify-center px-4 py-8">
      <Skeleton class="h-9 w-56" />
    </div>
    <div class="flex flex-col gap-2.5 border-t border-border/70 px-4 py-3.5">
      <Skeleton class="h-3.5 w-48" />
      <Skeleton class="h-3.5 w-32" />
    </div>
  </div>
  <Skeleton class="h-4 w-full max-w-md" />
  <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <Skeleton class="h-10 w-full rounded-md sm:w-24" />
    <Skeleton class="h-10 w-full rounded-md sm:w-32" />
  </div>
</section>
