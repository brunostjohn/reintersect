<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  const SKELETON_ROWS = ["first", "second", "third"];
</script>

<div
  class="divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20"
  role="status"
  aria-label={m.public_links_settings_loading()}
  aria-busy="true"
>
  {#each SKELETON_ROWS as row (row)}
    <div class="flex h-16 items-center gap-3 px-4 @sm:px-5">
      <Skeleton class="size-8 shrink-0 rounded-md" />
      <div class="min-w-0 flex-1 space-y-1.5">
        <Skeleton class="h-3.5 w-48 max-w-full" />
        <Skeleton class="h-3 w-64 max-w-full" />
      </div>
      <Skeleton class="size-8 shrink-0 rounded-md" />
    </div>
  {/each}
</div>
