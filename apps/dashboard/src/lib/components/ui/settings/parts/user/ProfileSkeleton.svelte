<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
</script>

{#snippet fieldBox(labelWidth: string, hint: boolean)}
  <div class="min-w-0">
    <span class="block text-sm"
      ><Skeleton class="inline-block h-3.5 align-middle {labelWidth}" /></span
    >
    <Skeleton class="mt-1.5 h-9 w-full rounded-md" />
    <span class="block min-h-6 pt-1 text-[13px] leading-5">
      {#if hint}
        <Skeleton class="inline-block h-3 w-56 max-w-full align-middle" />
      {/if}
    </span>
  </div>
{/snippet}

<div role="status" aria-label={m.common_status_loading()} aria-busy="true">
  <section class="mb-10">
    <Skeleton class="mb-3 h-4 w-12" />
    <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
      <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
        <Skeleton class="size-14 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1 space-y-2">
          <Skeleton class="h-3.5 w-28" />
          <Skeleton class="h-3 w-64 max-w-full" />
        </div>
        <Skeleton class="h-8 w-20 shrink-0 rounded-md" />
      </div>
      <div class="@container/name-row border-t border-border/70 px-4 pt-4 pb-2 @sm:px-5">
        <div class="grid gap-x-3 @[28rem]/name-row:grid-cols-2">
          {@render fieldBox("w-20", false)}
          {@render fieldBox("w-20", false)}
        </div>
        <span class="block pb-2 text-[13px]">
          <Skeleton class="inline-block h-3 w-64 max-w-full align-middle" />
        </span>
      </div>
    </div>
  </section>

  <section>
    <Skeleton class="mb-3 h-4 w-36" />
    <div
      class="overflow-hidden rounded-xl border border-muted-foreground/20 px-4 pt-4 pb-2 @sm:px-5"
    >
      {@render fieldBox("w-12", true)}
    </div>
  </section>
</div>
