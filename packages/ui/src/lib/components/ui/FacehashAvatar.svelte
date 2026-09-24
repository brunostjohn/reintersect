<script module lang="ts">
  const failedImageUrls = new Set<string>();
  const loadedImageUrls = new Set<string>();
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { Facehash } from "@reintersect/facehash";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { cn } from "#lib/utils.js";

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    id: string;
    name: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
    /** While true, the fallback shows a skeleton instead of the Facehash. */
    loading?: boolean;
    imageClass?: string;
    placeholderClass?: string;
  }

  let {
    id,
    name,
    imageUrl,
    srcset,
    sizes,
    loading = false,
    imageClass,
    placeholderClass,
    class: className,
    ...rest
  }: Props = $props();

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  );

  const knownFailed = $derived(imageUrl != null && failedImageUrls.has(imageUrl));
  let directImageFailed = $state(false);
  const knownLoaded = $derived(
    !directImageFailed && imageUrl != null && loadedImageUrls.has(imageUrl),
  );
  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  const showFacehash = $derived(
    !loading && (!imageUrl || knownFailed || imageLoadingStatus === "error"),
  );
  const showRing = $derived(knownLoaded || imageLoadingStatus === "loaded" || showFacehash);

  let droppedSrcsetUrl = $state<string | null>(null);
  let loadedSrcset = $state<{ url: string; value: string | undefined } | null>(null);
  const srcsetDropped = $derived(imageUrl != null && droppedSrcsetUrl === imageUrl);
  const appliedSrcset = $derived.by(() => {
    if (imageUrl == null || srcsetDropped) return undefined;
    if (loadedSrcset && loadedSrcset.url === imageUrl) return loadedSrcset.value;
    return srcset;
  });

  const firstSrcsetCandidate = (value: string) =>
    value.trim().split(/\s+/)[0]?.replace(/,+$/, "") || undefined;
  const probeSrc = $derived.by(() => {
    if (imageUrl == null) return undefined;
    if (appliedSrcset == null) return imageUrl;
    return firstSrcsetCandidate(appliedSrcset) ?? imageUrl;
  });

  const freezeSrcset = () => {
    if (imageUrl == null) return;
    loadedSrcset = { url: imageUrl, value: appliedSrcset };
  };

  const dropSrcset = () => {
    droppedSrcsetUrl = imageUrl ?? null;
  };

  let tickPassed = $state(false);
  $effect(() => {
    const timeout = setTimeout(() => {
      tickPassed = true;
    }, 0);
    return () => clearTimeout(timeout);
  });
  const fallbackVisible = $derived(tickPassed || !imageUrl || knownFailed);
</script>

<Avatar.Root
  class={cn(className, showRing && "ring-1 ring-black/10 dark:ring-white/15")}
  onLoadingStatusChange={(status) => {
    imageLoadingStatus = status;
    if (status === "loaded") freezeSrcset();
    if (status === "loaded" && imageUrl) loadedImageUrls.add(imageUrl);
    if (status === "error" && appliedSrcset != null) {
      dropSrcset();
      return;
    }

    if (status === "error" && imageUrl) failedImageUrls.add(imageUrl);
  }}
  {...rest}
>
  {#if imageUrl && knownLoaded}
    <img
      src={imageUrl}
      srcset={appliedSrcset}
      {sizes}
      alt={name}
      class={cn("aspect-square size-full object-cover", imageClass)}
      onload={freezeSrcset}
      onerror={() => {
        if (appliedSrcset != null) {
          dropSrcset();
          return;
        }
        if (imageUrl) loadedImageUrls.delete(imageUrl);
        directImageFailed = true;
      }}
    >
  {:else}
    {#if imageUrl && !knownFailed}
      <Avatar.Image
        src={probeSrc}
        srcset={appliedSrcset}
        {sizes}
        alt={name}
        class={cn("object-cover", imageClass)}
        onerror={() => {
          if (appliedSrcset != null) {
            dropSrcset();
            return;
          }
          if (!srcsetDropped) return;
          if (imageUrl) failedImageUrls.add(imageUrl);
          imageLoadingStatus = "error";
        }}
      />
    {/if}
    <Avatar.Fallback class={cn("bg-transparent", placeholderClass)}>
      {#if fallbackVisible}
        {#if showFacehash}
          <Facehash {id} {initials} intensity3d="medium" size="100%" />
        {:else}
          <Skeleton class="size-full" />
        {/if}
      {/if}
    </Avatar.Fallback>
  {/if}
</Avatar.Root>
