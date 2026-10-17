<script module lang="ts">
  const STRIP_WIDTHS = [512, 1024] as const;
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { buildAssetVariantUrl } from "$lib/attachments/imageSources";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    image: string;
    sizes: string;
    class?: string;
  }

  const { image, sizes, class: className }: Props = $props();

  let failedVariant = $state<string | null>(null);
  let failedOriginal = $state<string | null>(null);

  const original = $derived(getRedirectUrl("banner", image));
  const variant = $derived(failedVariant !== image);
  const hidden = $derived(original === undefined || failedOriginal === image);
  const srcset = $derived(
    original === undefined
      ? undefined
      : Array.join(
          Array.map(
            STRIP_WIDTHS,
            (width) =>
              // i18n-ignore: srcset descriptor
              `${buildAssetVariantUrl({ base: original, width, format: "webp" })} ${width}w`,
          ),
          ", ",
        ),
  );
</script>

{#if !hidden && original !== undefined}
  <div
    class={cn("relative aspect-[44/9] w-full shrink-0 overflow-hidden bg-muted/60", className)}
    data-circle-banner=""
  >
    {#if variant}
      <img
        src={buildAssetVariantUrl({ base: original, width: STRIP_WIDTHS[0], format: "webp" })}
        {srcset}
        {sizes}
        alt=""
        class="size-full select-none object-cover"
        draggable="false"
        onerror={() => (failedVariant = image)}
      >
    {:else}
      <img
        src={original}
        alt=""
        class="size-full select-none object-cover"
        draggable="false"
        onerror={() => (failedOriginal = image)}
      >
    {/if}
  </div>
{/if}
