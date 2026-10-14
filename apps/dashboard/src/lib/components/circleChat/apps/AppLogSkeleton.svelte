<script module lang="ts">
  const TEXT_WIDTHS = ["w-3/5", "w-2/5", "w-1/2", "w-3/4", "w-1/3", "w-2/3"] as const;
</script>

<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import DividerLine from "$lib/components/circleChat/primitives/DividerLine.svelte";
  import { LOG_ICON_SLOT_CLASS, LOG_ROW_CLASS } from "./appLogGrid";
</script>

<div class="flex flex-col" aria-hidden="true" data-app-log-skeleton="">
  <DividerLine gutter={false}>
    <Skeleton class="h-3 w-12 shrink-0" />
  </DividerLine>

  {#each TEXT_WIDTHS as width, index (width)}
    <div class="@container/log-row px-2">
      <div class={LOG_ROW_CLASS} data-app-log-grid="">
        <span class="flex h-5 min-w-0 items-center gap-1.5 [grid-area:text]">
          <span class={LOG_ICON_SLOT_CLASS}>
            <Skeleton class="size-4 rounded-full" />
          </span>
          {#if index === 0}
            <Skeleton class="h-3 w-12 shrink-0" />
          {/if}
          <Skeleton class="h-3 {width}" />
        </span>

        <span
          class="mt-0.5 flex h-4 min-w-0 items-center gap-1.5 [grid-area:meta] @[36rem]/log-row:contents"
          data-app-log-meta=""
        >
          <Skeleton class="app-log-time h-2.5 w-10 shrink-0 @[36rem]/log-row:h-3" />
          <span class="app-log-topic flex min-w-0 items-center">
            <Skeleton class="h-2.5 w-24 @[36rem]/log-row:h-3" />
          </span>
        </span>

        <span class="hidden size-7 [grid-area:expand] @[36rem]/log-row:block"></span>

        <span class="size-7 [grid-area:menu] [@media(pointer:coarse)]:size-9"></span>
      </div>
    </div>
  {/each}
</div>
