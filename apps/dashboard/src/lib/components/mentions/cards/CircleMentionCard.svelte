<script lang="ts">
  import Globe2 from "@lucide/svelte/icons/globe-2";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import MentionCardSkeleton from "./MentionCardSkeleton.svelte";

  interface Props {
    id: string;
    label: string;
  }

  const { id, label }: Props = $props();
  const circleQuery = useZeroQuery(() => queries.circles.byId({ circleId: id }));
</script>

{#if circleQuery.loading}
  <MentionCardSkeleton />
{:else if circleQuery.current}
  <div class="space-y-3">
    <div class="flex items-center gap-3">
      <div class="bg-muted flex size-9 items-center justify-center rounded-md text-lg">
        {circleQuery.current.emoji ?? "#"}
      </div>
      <div class="min-w-0">
        <p class="truncate text-sm font-semibold">{circleQuery.current.name ?? label}</p>
        <p class="text-muted-foreground flex items-center gap-1 text-xs">
          {#if circleQuery.current.visibility === "public"}
            <Globe2 class="size-3" />
            Public circle
          {:else}
            <LockKeyhole class="size-3" />
            Private circle
          {/if}
        </p>
      </div>
    </div>
    {#if circleQuery.current.slug}
      <a
        href={`/circles/${circleQuery.current.slug}`}
        class="flex h-8 w-full items-center justify-center rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
        >Open circle</a
      >
    {/if}
  </div>
{:else}
  <div class="space-y-1">
    <p class="text-sm font-semibold">Circle unavailable</p>
    <p class="text-muted-foreground text-xs leading-relaxed">
      This circle may have been deleted or is no longer available.
    </p>
  </div>
{/if}
