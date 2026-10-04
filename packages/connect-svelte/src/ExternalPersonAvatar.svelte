<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { cn } from "@reintersect/ui/utils";
  import FaceImage from "./FaceImage.svelte";

  interface Props {
    id: string;
    name: string;
    imageUrl?: string | null;
    sizes?: string;
    class?: string;
  }

  const { id, name, imageUrl, sizes, class: className }: Props = $props();

  const initials = $derived(
    name
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join(""),
  );
  const fill = $derived(getColor(DEFAULT_COLORS, stringHash(id)));
</script>

<FaceImage src={imageUrl} {sizes} class={cn("[container-type:inline-size]", className)}>
  {#snippet fallback()}
    <span
      class="flex size-full items-center justify-center rounded-[inherit] text-[length:40cqi] font-semibold leading-none text-black"
      style:background-color={fill}
    >
      {initials}
    </span>
  {/snippet}
</FaceImage>
