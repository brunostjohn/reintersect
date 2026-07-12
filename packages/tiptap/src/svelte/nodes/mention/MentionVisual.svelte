<script lang="ts">
  import type { Mentionable } from "@/isomorphic";
  import { cn } from "@reintersect/ui";
  import { getMentionAdapter } from "./searchContext";

  interface Props {
    id: string;
    itemType: Mentionable;
    text: string;
    imageUrl?: string | null;
    emoji?: string | null;
    size: "chip" | "suggestion";
  }

  const { id, itemType, text, imageUrl, emoji, size }: Props = $props();
  const isChip = $derived(size === "chip");
  const ApplicationVisual = getMentionAdapter()?.visual;
</script>

{#if ApplicationVisual}
  <ApplicationVisual {id} label={text} type={itemType} {imageUrl} {emoji} {size} />
{:else if itemType === "circle"}
  <span
    class={cn(
      "bg-muted flex shrink-0 select-none items-center justify-center rounded-md",
      isChip ? "size-3.5 bg-transparent text-[0.9em] leading-none" : "size-6 text-sm",
    )}
    >{emoji ?? "#"}</span
  >
{:else if itemType === "post"}
  <span
    class={cn(
      "bg-muted flex shrink-0 select-none items-center justify-center rounded-md",
      isChip ? "size-3.5 bg-transparent text-[0.9em] leading-none" : "size-6 text-sm",
    )}
    >{emoji ?? "#"}</span
  >
{:else}
  <span
    class={cn(
      "bg-muted flex shrink-0 select-none items-center justify-center rounded-full font-semibold uppercase",
      isChip ? "size-3.5 text-[0.6em]" : "size-6 text-xs",
    )}
    >{text.slice(0, 1)}</span
  >
{/if}
