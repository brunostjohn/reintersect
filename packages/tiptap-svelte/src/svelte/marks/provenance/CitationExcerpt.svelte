<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { cn } from "@reintersect/ui/utils";
  import { citationExcerpt } from "./citationExcerpt";

  interface Props {
    content: JSONContent;
    quote: string;
  }

  const { content, quote }: Props = $props();

  const excerpt = $derived(citationExcerpt(content, quote));
</script>

<!-- biome-ignore format: excerpt boundaries are whitespace-sensitive -->
<span class="whitespace-pre-wrap break-words text-[13px] font-normal leading-[1.5] text-muted-foreground">{#if excerpt.leading}…{/if}{#each excerpt.segments as segment, index (index)}<svelte:element
  this={segment.highlighted ? "mark" : "span"}
  class={cn(
    "bg-transparent",
    segment.highlighted && "font-medium text-foreground",
    segment.marks.bold && "font-medium",
    segment.marks.italic && "italic",
    segment.marks.strike && "line-through",
  )}
>{#if segment.marks.code}<code class="rounded-[3px] bg-muted px-0.5 font-mono text-[0.9em]">{segment.text}</code>{:else}{segment.text}{/if}</svelte:element>{/each}{#if excerpt.trailing}…{/if}</span>
