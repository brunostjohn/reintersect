<script lang="ts">
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    label: string;
    framed: boolean;
    rows?: number;
    leadDivider?: boolean;
  }

  const { label, framed, rows = 6, leadDivider = !framed }: Props = $props();

  const NAME_WIDTHS = ["w-28", "w-36", "w-24", "w-32", "w-40", "w-28"];
  const META_WIDTHS = ["w-48", "w-40", "w-56", "w-44", "w-36", "w-52"];

  const rowIndexes = $derived(Array.from({ length: rows }, (_, index) => index));
</script>

<div
  class={cn(framed && "overflow-hidden rounded-xl border border-muted-foreground/20")}
  role="status"
  aria-label={label}
  aria-busy="true"
>
  {#each rowIndexes as index (index)}
    <div
      class={cn("@container/member-row", (index > 0 || leadDivider) && "border-t border-border/70")}
      data-member-skeleton-row=""
    >
      <div class="flex items-center gap-3 px-4 py-3 @sm:px-5">
        <Skeleton class="size-8 shrink-0 rounded-full" />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="block text-sm">
            <Skeleton
              class={cn("inline-block h-3.5 max-w-full align-middle", NAME_WIDTHS[index % 6])}
            />
          </span>
          <span class="block text-[13px]">
            <Skeleton
              class={cn("inline-block h-3 max-w-full align-middle", META_WIDTHS[index % 6])}
            />
          </span>
        </div>
        <div class="hidden w-28 shrink-0 justify-end @[24rem]/member-row:flex">
          <Skeleton class="h-8 w-20 rounded-md" />
        </div>
        <Skeleton class="size-8 shrink-0 rounded-md" />
      </div>
    </div>
  {/each}
</div>
