<script lang="ts">
  import { cn } from "@reintersect/ui";

  interface Props {
    class?: string;
    height?: string;
    position?: "top" | "bottom" | "both";
    blurLevels?: number[];
  }

  const {
    class: className,
    height = "30%",
    position = "bottom",
    blurLevels = [0.5, 1, 2, 4, 8, 16, 32, 64],
  }: Props = $props();
</script>

<div
  class={cn(
    "gradient-blur pointer-events-none absolute inset-x-0 z-10",
    className,
    position === "top" ? "top-0" : position === "bottom" ? "bottom-0" : "inset-y-0"
  )}
  style:height={position === "both" ? "100%" : height}
>
  <div
    class="absolute inset-0"
    style:z-index={1}
    style:backdrop-filter={`blur(${blurLevels[0]}px)`}
    style:-webkit-backdrop-filter={`blur(${blurLevels[0]}px)`}
    style:mask-image={position === "bottom"
      ? `linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)`
      : position === "top"
        ? `linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)`
        : `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`}
    style:-webkit-mask-image={position === "bottom"
      ? `linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)`
      : position === "top"
        ? `linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)`
        : `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`}
  ></div>

  {#each Array(blurLevels.length - 2).fill(null), index (index)}
    {@const blurIndex = index + 1}
    {@const startPercent = blurIndex * 12.5}
    {@const midPercent = (blurIndex + 1) * 12.5}
    {@const endPercent = (blurIndex + 2) * 12.5}
    {@const maskGradient =
      position === "bottom"
        ? `linear-gradient(to bottom, rgba(0,0,0,0) ${startPercent}%, rgba(0,0,0,1) ${midPercent}%, rgba(0,0,0,1) ${endPercent}%, rgba(0,0,0,0) ${endPercent + 12.5}%)`
        : position === "top"
          ? `linear-gradient(to top, rgba(0,0,0,0) ${startPercent}%, rgba(0,0,0,1) ${midPercent}%, rgba(0,0,0,1) ${endPercent}%, rgba(0,0,0,0) ${endPercent + 12.5}%)`
          : `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`}
    <div
      class="absolute inset-0"
      style:z-index={index + 2}
      style:backdrop-filter={`blur(${blurLevels[blurIndex]}px)`}
      style:-webkit-backdrop-filter={`blur(${blurLevels[blurIndex]}px)`}
      style:mask-image={maskGradient}
      style:-webkit-mask-image={maskGradient}
    ></div>
  {/each}

  <div
    class="absolute inset-0"
    style:z-index={blurLevels.length}
    style:backdrop-filter={`blur(${blurLevels[blurLevels.length - 1]}px)`}
    style:-webkit-backdrop-filter={`blur(${blurLevels[blurLevels.length - 1]}px)`}
    style:mask-image={position === "bottom"
      ? `linear-gradient(to bottom, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)`
      : position === "top"
        ? `linear-gradient(to top, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)`
        : `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`}
    style:-webkit-mask-image={position === "bottom"
      ? `linear-gradient(to bottom, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)`
      : position === "top"
        ? `linear-gradient(to top, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)`
        : `linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)`}
  ></div>
</div>
