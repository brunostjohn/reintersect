<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { buildBannerPictureSources } from "$lib/attachments/imageSources";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    image: string | null | undefined;
    slug: string;
    class?: string;
  }

  const { image, slug, class: className }: Props = $props();

  let failedImage = $state<string | null>(null);

  const variantsFailed = $derived(!!image && failedImage === image);
  const picture = $derived(variantsFailed ? undefined : buildBannerPictureSources({ image }));
  const fallbackUrl = $derived(
    image ? getRedirectUrl("banner", image) : `https://avatar.vercel.sh/${slug}`,
  );
  const imageClass = $derived(cn("h-full w-full select-none object-cover", className));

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
      alt={m.circles_banner_alt({ slug })}
      class={imageClass}
      draggable="false"
      loading="eager"
      onerror={onVariantError}
    >
  </picture>
{:else}
  <img
    src={fallbackUrl}
    alt={m.circles_banner_alt({ slug })}
    class={imageClass}
    draggable="false"
    loading="eager"
  >
{/if}
