<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    isPhone: boolean;
  }

  const { isPhone }: Props = $props();
</script>

{#if isPhone}
  <div
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
    aria-label={m.circles_members_loading()}
    aria-busy="true"
  >
    {#each ["member-1", "member-2", "member-3"] as row, index (row)}
      <div class="flex min-h-16 items-center gap-3 px-4">
        <Skeleton class="size-9 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1 space-y-2">
          <Skeleton class="h-4 w-28 max-w-[35vw]" />
          <Skeleton class="h-3 w-40 max-w-[45vw]" />
        </div>
        <Skeleton class="h-3 w-12 shrink-0" />
        <Skeleton class="size-4 shrink-0 rounded" />
      </div>
      {#if index < 2}
        <div class="ml-16 border-t border-border/50"></div>
      {/if}
    {/each}
  </div>
{:else}
  <div
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
    aria-label={m.circles_members_loading()}
    aria-busy="true"
  >
    <div class="grid h-10 grid-cols-[10rem_1fr_11rem_4.5rem] items-center gap-5 border-b px-5">
      <Skeleton class="h-3 w-10" />
      <Skeleton class="h-3 w-10" />
      <Skeleton class="h-3 w-8" />
    </div>
    {#each ["member-1", "member-2", "member-3"] as row (row)}
      <div
        class="grid min-h-14 grid-cols-[10rem_1fr_11rem_4.5rem] items-center gap-5 border-b border-border/40 px-5 last:border-b-0"
      >
        <div class="flex items-center gap-3">
          <Skeleton class="size-8 shrink-0 rounded-full" />
          <Skeleton class="h-4 w-20" />
        </div>
        <Skeleton class="h-4 w-48 max-w-full" />
        <Skeleton class="h-8 w-28 rounded-md" />
        <Skeleton class="ml-auto h-4 w-6" />
      </div>
    {/each}
  </div>
{/if}
