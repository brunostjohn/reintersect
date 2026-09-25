<script lang="ts">
  import { cn } from "#lib/utils.js";

  const DEFAULT_BLUR_LEVELS = [0.5, 1, 2, 4, 8, 16, 32, 64];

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
    blurLevels = DEFAULT_BLUR_LEVELS,
  }: Props = $props();

  const resolvedBlurLevels = $derived(blurLevels.length > 0 ? blurLevels : DEFAULT_BLUR_LEVELS);

  const positionClass = $derived.by(() => {
    if (position === "top") return "top-0";
    if (position === "bottom") return "bottom-0";
    return "inset-y-0";
  });

  const containerHeight = $derived(position === "both" ? "100%" : height);

  const getMaskImage = (index: number, layerCount: number) => {
    if (position === "both") {
      return "linear-gradient(rgba(0,0,0,0) 0%, rgba(0,0,0,1) 5%, rgba(0,0,0,1) 95%, rgba(0,0,0,0) 100%)";
    }

    // i18n-ignore: CSS gradient direction
    const direction = position === "top" ? "to top" : "to bottom";
    if (layerCount === 1) {
      return `linear-gradient(${direction}, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 100%)`;
    }

    const step = 100 / layerCount;

    if (index === layerCount - 1) {
      return `linear-gradient(${direction}, rgba(0,0,0,0) ${100 - step}%, rgba(0,0,0,1) 100%)`;
    }

    const startPercent = index * step;
    const midPercent = Math.min((index + 1) * step, 100);
    const endPercent = Math.min((index + 2) * step, 100);
    const fadeEndPercent = Math.min((index + 3) * step, 100);

    return `linear-gradient(${direction}, rgba(0,0,0,0) ${startPercent}%, rgba(0,0,0,1) ${midPercent}%, rgba(0,0,0,1) ${endPercent}%, rgba(0,0,0,0) ${fadeEndPercent}%)`;
  };
</script>

<div
  class={cn("gradient-blur pointer-events-none absolute inset-x-0 z-10", className, positionClass)}
  style:height={containerHeight}
>
  {#each resolvedBlurLevels as blurLevel, index (index)}
    {@const maskImage = getMaskImage(index, resolvedBlurLevels.length)}
    <div
      class="absolute inset-0"
      style:z-index={index + 1}
      style:backdrop-filter={`blur(${blurLevel}px)`}
      style:-webkit-backdrop-filter={`blur(${blurLevel}px)`}
      style:mask-image={maskImage}
      style:-webkit-mask-image={maskImage}
    ></div>
  {/each}
</div>
