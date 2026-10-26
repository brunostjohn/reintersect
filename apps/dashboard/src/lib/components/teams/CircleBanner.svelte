<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Effect } from "effect";
  import { BANNER_SIZES, buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { evictFailedGeneratedBanner } from "$lib/pwa/generatedBannerCache";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    image: string | null | undefined;
    slug: string;
    alt?: string;
    sizes?: string;
    class?: string;
    onFallbackError?: () => void;
  }

  const {
    image,
    slug,
    alt,
    sizes = BANNER_SIZES,
    class: className,
    onFallbackError,
  }: Props = $props();

  let failedImage = $state<string | null>(null);
  let imageWidth = $state(0);

  const variantsFailed = $derived(!!image && failedImage === image);
  const directImage = $derived(
    image && /^(?:https?:|blob:|data:image\/)/iu.test(image) ? image : undefined,
  );
  const picture = $derived(variantsFailed ? undefined : buildBannerPictureSources({ image }));
  const fallbackUrl = $derived(
    directImage ?? (image ? getRedirectUrl("banner", image) : `https://avatar.vercel.sh/${slug}`),
  );
  const imageClass = $derived(cn("h-full w-full select-none object-cover", className));
  const imageAlt = $derived(alt ?? m.circles_banner_alt({ slug }));
  const resolvedSizes = $derived(imageWidth > 0 ? `${imageWidth}px` : sizes);

  const onVariantError = () => {
    failedImage = image ?? null;
  };
</script>

{#if picture}
  <picture class="contents">
    {#each picture.sources as { type, srcset } (type)}
      <source {type} {srcset} sizes={resolvedSizes}>
    {/each}
    <img
      src={picture.src}
      srcset={picture.srcset}
      sizes={resolvedSizes}
      alt={imageAlt}
      class={imageClass}
      draggable="false"
      loading="eager"
      onerror={onVariantError}
      bind:clientWidth={imageWidth}
    >
  </picture>
{:else}
  <img
    src={fallbackUrl}
    alt={imageAlt}
    class={imageClass}
    draggable="false"
    loading="eager"
    onerror={() => {
      if (fallbackUrl) Effect.runFork(evictFailedGeneratedBanner(fallbackUrl));
      onFallbackError?.();
    }}
  >
{/if}
