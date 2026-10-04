<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ReviewAnnotation } from "./reviewAnnotations";
  import type { ReviewFile, ReviewPatch } from "./types.ts";
  import { CUSTOM_HEADER_SLOT_ID, getLineAnnotationName } from "@pierre/diffs";
  import ReviewFileHeader from "./ReviewFileHeader.svelte";
  import { annotationLine } from "./reviewAnnotations";

  interface Props {
    host: HTMLElement;
    file: ReviewFile;
    patch: ReviewPatch | undefined;
    collapsed: boolean;
    annotations: ReadonlyArray<ReviewAnnotation>;
    onToggle: () => void;
    annotation: Snippet<[ReviewAnnotation]>;
  }

  const { host, file, patch, collapsed, annotations, onToggle, annotation }: Props = $props();

  const slotted =
    (target: HTMLElement, slot: string): Attachment<HTMLElement> =>
    (node) => {
      node.slot = slot;
      target.appendChild(node);

      return () => node.remove();
    };

  const annotationSlot = (item: ReviewAnnotation) =>
    getLineAnnotationName({ side: item.range.side, lineNumber: annotationLine(item) });
</script>

<span hidden>
  <div {@attach slotted(host, CUSTOM_HEADER_SLOT_ID)}>
    <ReviewFileHeader {file} {patch} {collapsed} {onToggle} />
  </div>
</span>
{#if !collapsed}
  {#each annotations as item (item.key)}
    <span hidden>
      <div class="px-2 py-1.5 font-sans" {@attach slotted(host, annotationSlot(item))}>
        {@render annotation(item)}
      </div>
    </span>
  {/each}
{/if}
