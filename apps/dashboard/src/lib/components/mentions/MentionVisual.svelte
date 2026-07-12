<script lang="ts">
  import type { MentionVisualProps } from "@reintersect/tiptap/svelte";
  import { cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  const { id, type, emoji, size }: MentionVisualProps = $props();
  const isChip = $derived(size === "chip");
  const circleQuery = useZeroQuery(() =>
    type === "circle" && !emoji ? queries.circles.byId({ circleId: id }) : undefined,
  );
  const circleEmoji = $derived(emoji ?? circleQuery.current?.emoji ?? "#");
</script>

{#if type === "circle" || type === "post"}
  <span
    class={cn(
      "bg-muted flex shrink-0 select-none items-center justify-center rounded-md",
      isChip ? "size-3.5 bg-transparent text-[0.9em] leading-none" : "size-6 text-sm",
    )}
    >{circleEmoji}</span
  >
{:else}
  <AvatarWrapper memberId={id} class={cn("shrink-0", isChip ? "size-3.5" : "size-6")} />
{/if}
