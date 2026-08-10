<script lang="ts">
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    blockStart?: boolean;
    blockEnd?: boolean;
  }

  const { blockStart = true, blockEnd = true }: Props = $props();
</script>

<div
  class={cn(
    "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8",
    blockStart && "pt-2",
    blockEnd && "pb-2",
  )}
  aria-hidden="true"
>
  <div
    class={cn(
      "mx-auto flex flex-col border-x bg-muted/50",
      blockStart && "rounded-t-lg border-t",
      blockEnd && "rounded-b-lg border-b",
    )}
  >
    <div class="pb-3 pt-3 sm:pb-4 sm:pt-4">
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-1.5 px-3 sm:px-4">
          <Skeleton class="size-6 shrink-0 rounded-full" />
          <Skeleton class="h-4 w-28" />
          <Skeleton class="h-3 w-16" />
        </div>
        <div class="mb-2 mt-1 px-3 sm:px-4">
          <Skeleton class="h-5 w-full max-w-lg" />
          <Skeleton class="mt-3 h-5 w-full max-w-lg" />
          <Skeleton class="mt-3 h-5 w-4/5 max-w-md" />
        </div>
        <div class="flex min-h-7 items-center px-4 md:hidden">
          <Skeleton class="size-7 rounded-md" />
        </div>
      </div>
    </div>
  </div>
</div>
