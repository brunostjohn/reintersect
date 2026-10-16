<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import {
    type PreviewSegmentMarks,
    projectPreviewSegments,
  } from "@reintersect/tiptap/isomorphic/projection";
  import { cn } from "@reintersect/ui/utils";
  import { useResizeObserver } from "runed";

  interface Props {
    content: unknown;
    class?: string;
  }

  const { content, class: className }: Props = $props();

  const segments = $derived(
    content !== null && typeof content === "object"
      ? projectPreviewSegments(content as JSONContent)
      : [],
  );

  let bodyElement = $state<HTMLElement | null>(null);
  let overflowing = $state(false);

  const measureOverflow = () => {
    if (bodyElement === null) return;

    overflowing = bodyElement.scrollHeight > bodyElement.clientHeight;
  };

  $effect(() => {
    void segments;
    measureOverflow();
  });

  useResizeObserver(() => bodyElement, measureOverflow);

  const textClass = (marks: PreviewSegmentMarks) =>
    cn(
      marks.bold && "font-medium text-foreground/80",
      marks.italic && "italic",
      marks.strike && "line-through",
      marks.code &&
        "rounded-[3px] bg-muted font-mono text-[0.9em] text-foreground/90 ring-2 ring-muted",
    );

  const showsMentionGlyph = (itemType: string) =>
    itemType !== "person" && itemType !== "reintersect" && itemType !== "app";
</script>

<div class={cn("relative", className)}>
  <p
    class={cn(
      "max-h-[78px] overflow-hidden whitespace-pre-wrap",
      overflowing && "[mask-image:linear-gradient(to_bottom,black_54px,transparent_78px)]",
    )}
    bind:this={bodyElement}
  >
    <!-- biome-ignore format: segment boundaries are whitespace-sensitive, so the branches must stay adjacent -->
    {#each segments as segment, index (index)}{#if segment.type === "mention"}<span
        class="rounded-[3px] bg-muted text-foreground/80 ring-2 ring-muted"
        data-mention-id={segment.attrs.id}
        >{#if showsMentionGlyph(segment.attrs.itemType)}<span class="mr-[3px] select-none"
            >{segment.attrs.emoji ?? "#"}</span
          >{/if}{segment.attrs.text}</span
      >{:else}<span class={textClass(segment.marks)}>{segment.text}</span>{/if}{/each}
  </p>
</div>
