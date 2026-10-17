<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    image: string | null | undefined;
    slug: string;
    alt?: string;
    class?: string;
    onFallbackError?: () => void;
  }

  const { image, slug, alt, class: className, onFallbackError }: Props = $props();

  let failedImage = $state<string | null>(null);

  const variantsFailed = $derived(!!image && failedImage === image);
  const picture = $derived(variantsFailed ? undefined : buildBannerPictureSources({ image }));
  const fallbackUrl = $derived(
    image ? getRedirectUrl("banner", image) : `https://avatar.vercel.sh/${slug}`,
  );
  const imageClass = $derived(cn("h-full w-full select-none object-cover", className));
  const imageAlt = $derived(alt ?? m.circles_banner_alt({ slug }));

  const onVariantError = () => {
    failedImage = image ?? null;
  };
</script>

{#if picture}
  <picture class="contents">
    {#each picture.sources as { type, srcset } (type)}
      <source {type} {srcset} sizes={picture.sizes}>
    {/each}
    <img
      src={picture.src}
      srcset={picture.srcset}
      sizes={picture.sizes}
      alt={imageAlt}
      class={imageClass}
      draggable="false"
      loading="eager"
      onerror={onVariantError}
    >
  </picture>
{:else}
  <img
    src={fallbackUrl}
    alt={imageAlt}
    class={imageClass}
    draggable="false"
    loading="eager"
    onerror={onFallbackError}
  >
{/if}
