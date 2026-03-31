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

  const positionClass = $derived.by(() => {
    if (position === "top") return "top-0";
    if (position === "bottom") return "bottom-0";
    return "inset-y-0";
  });

  const containerHeight = $derived(position === "both" ? "100%" : height);

  const firstMaskImage = $derived.by(() => {
    if (position === "bottom") {
      return "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)";
    }
    if (position === "top") {
      return "linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)";
    }
    return "linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)";
  });

  const lastMaskImage = $derived.by(() => {
    if (position === "bottom") {
      return "linear-gradient(to bottom, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)";
    }
    if (position === "top") {
      return "linear-gradient(to top, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)";
    }
    return "linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)";
  });

  const getMaskGradient = (startPercent: number, midPercent: number, endPercent: number) => {
    if (position === "bottom") {
      return `linear-gradient(to bottom, rgba(0,0,0,0) ${startPercent}%, rgba(0,0,0,1) ${midPercent}%, rgba(0,0,0,1) ${endPercent}%, rgba(0,0,0,0) ${endPercent + 12.5}%)`;
    }
    if (position === "top") {
      return `linear-gradient(to top, rgba(0,0,0,0) ${startPercent}%, rgba(0,0,0,1) ${midPercent}%, rgba(0,0,0,1) ${endPercent}%, rgba(0,0,0,0) ${endPercent + 12.5}%)`;
    }
    return "linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)";
  };
</script>

<div
  class={cn(
    "gradient-blur pointer-events-none absolute inset-x-0 z-10",
    className,
    positionClass
  )}
  style:height={containerHeight}
>
  <div
    class="absolute inset-0"
    style:z-index={1}
    style:backdrop-filter={`blur(${blurLevels[0]}px)`}
    style:-webkit-backdrop-filter={`blur(${blurLevels[0]}px)`}
    style:mask-image={firstMaskImage}
    style:-webkit-mask-image={firstMaskImage}
  ></div>

  {#each Array(blurLevels.length - 2).fill(null) as _, index (index)}
    {@const blurIndex = index + 1}
    {@const startPercent = blurIndex * 12.5}
    {@const midPercent = (blurIndex + 1) * 12.5}
    {@const endPercent = (blurIndex + 2) * 12.5}
    {@const maskGradient = getMaskGradient(startPercent, midPercent, endPercent)}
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
    style:mask-image={lastMaskImage}
    style:-webkit-mask-image={lastMaskImage}
  ></div>
</div>
