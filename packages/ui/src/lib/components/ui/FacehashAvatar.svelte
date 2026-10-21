<script module lang="ts">
  const failedImageUrls = new Set<string>();
  const loadedImageUrls = new Set<string>();

  const SKELETON_BUDGET_MS = 3000;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { Facehash } from "@reintersect/facehash";
  import { onDestroy } from "svelte";
  import {
    AVATAR_FALLBACK_CLASS,
    AVATAR_ROOT_CLASS,
  } from "#lib/components/ui/avatar/avatarClasses.js";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { useServerFaces } from "#lib/serverFaces.js";
  import { cn } from "#lib/utils.js";

  interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    id: string;
    name: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
    /** While true, the fallback shows a skeleton instead of the Facehash. */
    loading?: boolean;
    imageClass?: string;
    placeholderClass?: string;
    badge?: Snippet;
    faceClass?: string;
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
    badge,
    faceClass,
    class: className,
    ...rest
  }: Props = $props();

  let destroyed = $state(false);
  onDestroy(() => {
    destroyed = true;
  });

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  );

  const serverFaces = useServerFaces();
  const knownFailed = $derived(imageUrl != null && failedImageUrls.has(imageUrl));
  let directImageFailed = $state(false);
  const knownLoaded = $derived(
    !directImageFailed && imageUrl != null && loadedImageUrls.has(imageUrl),
  );
  let serverLoadedUrl = $state<string | null>(null);
  let serverFailedUrl = $state<string | null>(null);
  const serverFailed = $derived(serverFaces && imageUrl != null && serverFailedUrl === imageUrl);
  const serverImage = $derived(serverFaces && imageUrl != null && !knownFailed && !serverFailed);
  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  let skeletonExpired = $state(false);
  const showFacehash = $derived(
    skeletonExpired ||
      (!loading && (!imageUrl || knownFailed || serverFailed || imageLoadingStatus === "error")),
  );
  const showRing = $derived(
    serverImage || knownLoaded || imageLoadingStatus === "loaded" || showFacehash,
  );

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
    if (destroyed) return;
    if (imageUrl == null) return;
    loadedSrcset = { url: imageUrl, value: appliedSrcset };
  };

  const freezeLoadedImage = (event: Event & { currentTarget: Element }) => {
    if (destroyed || !event.currentTarget.isConnected) return;
    const url = event.currentTarget.getAttribute("src");
    if (url === null) return;

    loadedSrcset = { url, value: event.currentTarget.getAttribute("srcset") ?? undefined };
  };

  const dropSrcset = () => {
    droppedSrcsetUrl = imageUrl ?? null;
  };

  const plain = $derived(!(imageUrl || loading || serverFaces));
  const knownLoadedImage = $derived(!serverFaces && imageUrl != null && knownLoaded);
  const probing = $derived(!(plain || knownLoadedImage));
  let tickPassed = $state(false);
  $effect(() => {
    if (!(imageUrl && probing)) return;

    const timeout = setTimeout(() => {
      tickPassed = true;
    }, 0);
    return () => clearTimeout(timeout);
  });
  const fallbackVisible = $derived(tickPassed || !imageUrl || knownFailed || serverFailed);
  const skeletonShown = $derived(
    probing && !serverFaces && fallbackVisible && !showFacehash && imageLoadingStatus !== "loaded",
  );
  $effect(() => {
    if (!skeletonShown) return;

    const timeout = setTimeout(() => {
      skeletonExpired = true;
    }, SKELETON_BUDGET_MS);
    return () => clearTimeout(timeout);
  });
  const rootClass = $derived(
    cn(
      serverFaces && "isolate",
      showRing && "[--avatar-ring:rgb(0_0_0/0.1)] dark:[--avatar-ring:rgb(255_255_255/0.15)]",
      showRing && !badge && "ring-1 ring-[color:var(--avatar-ring)]",
      className,
      badge && "overflow-visible",
    ),
  );
</script>

{#snippet framed(content: Snippet)}
  {#if badge}
    <span
      class={cn(
        "absolute inset-[calc(-1*var(--avatar-ring-width))] flex rounded-[inherit] border-[length:var(--avatar-ring-width)] border-transparent [--avatar-ring-width:1px]",
        showRing && "border-[color:var(--avatar-ring)]",
        faceClass,
      )}
      data-avatar-frame=""
    >
      <span class="relative flex size-full overflow-hidden rounded-[inherit]">
        {@render content()}
      </span>
    </span>
    {@render badge()}
  {:else}
    {@render content()}
  {/if}
{/snippet}

{#snippet plainFacehash()}
  <span
    class={cn(AVATAR_FALLBACK_CLASS, cn("bg-transparent", placeholderClass))}
    data-status="loading"
    data-avatar-fallback=""
  >
    <Facehash {id} {initials} intensity3d="medium" size="100%" />
  </span>
{/snippet}

{#if plain}
  <span
    class={cn(AVATAR_ROOT_CLASS, rootClass)}
    data-status="loading"
    data-avatar-root=""
    {...rest}
  >
    {@render framed(plainFacehash)}
  </span>
{:else if knownLoadedImage}
  <span
    class={cn(AVATAR_ROOT_CLASS, rootClass)}
    {...rest}
    data-avatar-root=""
    data-status="loading"
  >
    {@render framed(face)}
  </span>
{:else}
  <Avatar.Root
    class={rootClass}
    onLoadingStatusChange={(status) => {
      if (destroyed) return;
      imageLoadingStatus = status;
      if (status === "loaded") freezeSrcset();
      if (status === "loaded" && imageUrl) loadedImageUrls.add(imageUrl);
      if (status === "error" && appliedSrcset != null) {
        dropSrcset();
        return;
      }

      if (status === "error" && imageUrl) failedImageUrls.add(imageUrl);
    }}
    role={serverFaces ? "img" : undefined}
    aria-label={serverFaces ? name : undefined}
    {...rest}
  >
    {#snippet child({ props })}
      <span {...props}> {@render framed(face)} </span>
    {/snippet}
  </Avatar.Root>
{/if}

{#snippet face()}
  {#if imageUrl && serverImage}
    {#if serverLoadedUrl !== imageUrl}
      <span class={cn("absolute inset-0 flex", placeholderClass)}>
        <Facehash {id} {initials} intensity3d="medium" size="100%" />
      </span>
    {/if}
    <img
      src={imageUrl}
      srcset={appliedSrcset}
      {sizes}
      alt=""
      class={cn("relative aspect-square size-full object-cover", imageClass)}
      onload={(event) => {
        if (destroyed || !event.currentTarget.isConnected) return;
        serverLoadedUrl = event.currentTarget.getAttribute("src");
        freezeLoadedImage(event);
      }}
      onerror={(event) => {
        if (destroyed || !event.currentTarget.isConnected) return;
        const url = event.currentTarget.getAttribute("src");
        if (event.currentTarget.hasAttribute("srcset")) {
          droppedSrcsetUrl = url;
          return;
        }
        if (url) failedImageUrls.add(url);
        serverFailedUrl = url;
      }}
    >
  {:else if imageUrl && knownLoaded}
    <img
      src={imageUrl}
      srcset={appliedSrcset}
      {sizes}
      alt={name}
      class={cn("aspect-square size-full object-cover", imageClass)}
      onload={freezeLoadedImage}
      onerror={(event) => {
        if (destroyed || !event.currentTarget.isConnected) return;
        const url = event.currentTarget.getAttribute("src");
        if (event.currentTarget.hasAttribute("srcset")) {
          droppedSrcsetUrl = url;
          return;
        }
        if (url) loadedImageUrls.delete(url);
        directImageFailed = true;
      }}
    >
  {:else}
    {#if imageUrl && !knownFailed && !serverFailed}
      <Avatar.Image
        src={probeSrc}
        srcset={appliedSrcset}
        {sizes}
        alt={name}
        class={cn("object-cover", imageClass)}
        onerror={() => {
          if (destroyed) return;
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
          <Skeleton tag="span" class="size-full" />
        {/if}
      {/if}
    </Avatar.Fallback>
  {/if}
{/snippet}
