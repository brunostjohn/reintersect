<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { AgentConversationRowSkeleton } from "$lib/components/agents/rows";

  const ROW_TITLE_WIDTHS = ["w-64", "w-48", "w-56", "w-40"];
  const CARD_TITLE_WIDTHS = ["w-24", "w-32", "w-28"];
</script>

<SkeletonContext group="agent-new-conversation" timeToShowMs={300}>
  <div class="flex flex-col gap-8" aria-hidden="true">
    <div class="flex flex-col gap-3">
      <div class="flex items-baseline justify-between px-1">
        <Skeleton class="h-3.5 w-44" />
      </div>
      <div class="divide-y overflow-clip rounded-xl border">
        {#each ROW_TITLE_WIDTHS as titleWidth (titleWidth)}
          <div>
            <AgentConversationRowSkeleton {titleWidth} />
          </div>
        {/each}
      </div>
    </div>

    <div class="flex flex-col gap-3">
      <div class="flex items-baseline justify-between px-1">
        <Skeleton class="h-3.5 w-32" />
        <Skeleton class="h-3.5 w-16" />
      </div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {#each CARD_TITLE_WIDTHS as titleWidth (titleWidth)}
          <div
            class="flex flex-row items-start gap-3 rounded-xl border border-border/70 p-4 sm:flex-col sm:gap-4"
          >
            <Skeleton class="size-8 shrink-0 rounded-full" />
            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton class="h-5 max-w-full {titleWidth}" />
              <div
                class="flex h-[calc(2*1.45*13px)] flex-col justify-between sm:h-[calc(3*1.45*13px)]"
              >
                <Skeleton class="h-3 w-full" />
                <Skeleton class="h-3 w-4/5" />
                <Skeleton class="h-3 w-3/5 max-sm:hidden" />
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>
</SkeletonContext>
