<script lang="ts">
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    blockStart?: boolean;
    blockEnd?: boolean;
  }

  const { blockStart = true, blockEnd = true }: Props = $props();
</script>

<div class="@container/reply w-full" aria-hidden="true">
  <div
    class={cn(
      "mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8 [@container_reply_(max-width:479px)]:px-3",
      blockStart && "pt-2 [@container_reply_(max-width:479px)]:pt-1.5",
      blockEnd && "pb-2 [@container_reply_(max-width:479px)]:pb-1.5",
    )}
  >
    <div
      class={cn(
        "mx-auto flex flex-col border-x bg-muted/50",
        blockStart && "rounded-t-[32px] border-t",
        blockEnd && "rounded-b-[32px] border-b",
      )}
    >
      <div class="py-5 [@container_reply_(max-width:479px)]:py-2.5">
        <div class="flex flex-col gap-2 [@container_reply_(max-width:479px)]:gap-1.5">
          <div class="flex items-center gap-2 px-5 [@container_reply_(max-width:479px)]:px-3">
            <Skeleton class="size-6 shrink-0 rounded-full" />
            <Skeleton
              class="h-4 w-28 [@container_reply_(max-width:479px)]:h-3.5 [@container_reply_(max-width:479px)]:w-24"
            />
            <Skeleton class="h-3 w-16 [@container_reply_(max-width:479px)]:w-12" />
          </div>
          <div
            class="mb-2 mt-1 px-5 [@container_reply_(max-width:479px)]:my-0.5 [@container_reply_(max-width:479px)]:px-3"
          >
            <Skeleton class="h-5 w-full max-w-lg [@container_reply_(max-width:479px)]:h-4" />
            <Skeleton
              class="mt-3 h-5 w-full max-w-lg [@container_reply_(max-width:479px)]:mt-2 [@container_reply_(max-width:479px)]:h-4"
            />
            <Skeleton
              class="mt-3 h-5 w-4/5 max-w-md [@container_reply_(max-width:479px)]:mt-2 [@container_reply_(max-width:479px)]:h-4"
            />
          </div>
          <div
            class="flex min-h-7 items-center px-5 md:hidden [@container_reply_(max-width:479px)]:px-3"
          >
            <Skeleton class="size-7 rounded-md" />
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
