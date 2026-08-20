<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { LightboxImage } from "./types";
  import { prefersReducedMotion } from "svelte/motion";

  interface Props {
    images: readonly LightboxImage[];
    activeIndex: number;
    onSelect: (index: number) => void;
  }

  const { images, activeIndex, onSelect }: Props = $props();

  const centerWhenActive =
    (index: number): Attachment<HTMLElement> =>
    (element) => {
      if (index !== activeIndex) return;

      element.scrollIntoView({
        block: "nearest",
        inline: "center",
        behavior: prefersReducedMotion.current ? "instant" : "smooth",
      });
    };
</script>

<div
  class="flex w-full max-w-3xl gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&>*]:shrink-0 [&::-webkit-scrollbar]:hidden"
>
  {#each images as image, index (index)}
    <button
      type="button"
      aria-label={`Show image ${index + 1}`}
      aria-current={index === activeIndex}
      class="focus-visible:ring-ring overflow-hidden rounded-md transition-opacity focus-visible:outline-none focus-visible:ring-2 {index ===
      activeIndex
        ? 'ring-primary opacity-100 ring-2'
        : 'opacity-50 hover:opacity-80'}"
      onclick={() => onSelect(index)}
      {@attach centerWhenActive(index)}
    >
      <img src={image.url} alt="" draggable="false" class="h-14 w-20 object-cover">
    </button>
  {/each}
</div>
