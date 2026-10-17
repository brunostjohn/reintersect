<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    image: string;
    sizes: string;
    class?: string;
  }

  const { image, sizes, class: className }: Props = $props();

  let failedVariant = $state<string | null>(null);
  let failedOriginal = $state<string | null>(null);
  let imageWidth = $state(0);

  const directImage = $derived(/^(?:https?:|blob:|data:image\/)/iu.test(image) ? image : undefined);
  const original = $derived(directImage ?? getRedirectUrl("banner", image));
  const picture = $derived(
    failedVariant === image ? undefined : buildBannerPictureSources({ image }),
  );
  const hidden = $derived(original === undefined || failedOriginal === image);
  const resolvedSizes = $derived(imageWidth > 0 ? `${imageWidth}px` : sizes);
</script>

{#if !hidden && original !== undefined}
  <div
    class={cn("relative aspect-[44/9] w-full shrink-0 overflow-hidden bg-muted/60", className)}
    data-circle-banner=""
  >
    {#if picture}
      <picture class="contents">
        {#each picture.sources as { type, srcset } (type)}
          <source {type} {srcset} sizes={resolvedSizes}>
        {/each}
        <img
          src={picture.src}
          srcset={picture.srcset}
          sizes={resolvedSizes}
          alt=""
          class="size-full select-none object-cover"
          draggable="false"
          onerror={() => (failedVariant = image)}
          bind:clientWidth={imageWidth}
        >
      </picture>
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
