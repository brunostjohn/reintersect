<script module lang="ts">
  import type { ToolkitLogoBounds } from "./toolkitLogoProfile";

  type ToolkitLogoSize = "sm" | "md" | "lg";

  const SIZE_STYLES = {
    sm: { box: "size-4 rounded-sm", inkSpan: 0.84 },
    md: { box: "size-6 rounded-md", inkSpan: 0.72 },
    lg: { box: "size-8 rounded-lg", inkSpan: 0.72 },
  } as const;

  const PLATE_CLASS = "bg-card ring-1 ring-black/10 dark:ring-white/15";

  const failedSlugs = new Set<string>();
  const corsBlockedSlugs = new Set<string>();

  const artworkStyle = (bounds: ToolkitLogoBounds, inkSpan: number) => {
    const scale = inkSpan / Math.max(bounds.width, bounds.height);
    const left = (0.5 - scale * (bounds.x + bounds.width / 2)) * 100;
    const top = (0.5 - scale * (bounds.y + bounds.height / 2)) * 100;
    const span = scale * 100;

    return `left:${left.toFixed(3)}%;top:${top.toFixed(3)}%;width:${span.toFixed(3)}%;height:${span.toFixed(3)}%`;
  };
</script>

<script lang="ts">
  import BlocksIcon from "@lucide/svelte/icons/blocks";
  import { cn } from "@reintersect/ui/utils";
  import { toolkitLogoUrl } from "$lib/utils";
  import {
    readToolkitGlyphMask,
    type ToolkitGlyphMask,
    toolkitGlyphMask,
  } from "./toolkitGlyphMask";
  import {
    FULL_BOUNDS,
    NEUTRAL_PROFILE,
    profileToolkitLogo,
    readToolkitLogoProfile,
    type ToolkitLogoProfile,
  } from "./toolkitLogoProfile";

  interface Props {
    slug?: string;
    size?: ToolkitLogoSize;
    class?: string;
  }

  interface LoadedLogo {
    slug: string;
    profile: ToolkitLogoProfile;
    glyph: ToolkitGlyphMask | undefined;
  }

  const { slug, size = "md", class: className }: Props = $props();

  let loaded = $state<LoadedLogo | undefined>();
  let corsBlockedSlug = $state<string | undefined>();
  let failedSlug = $state<string | undefined>();

  const logo = $derived(toolkitLogoUrl(slug));
  const current = $derived(loaded !== undefined && loaded.slug === slug ? loaded : undefined);
  const memoised = $derived(slug === undefined ? undefined : readToolkitLogoProfile(slug));
  const memoisedGlyph = $derived(slug === undefined ? undefined : readToolkitGlyphMask(slug));
  const profile = $derived(current?.profile ?? memoised);
  const glyph = $derived(current?.glyph ?? memoisedGlyph);
  const failed = $derived(slug === undefined || failedSlug === slug || failedSlugs.has(slug));
  const corsBlocked = $derived(
    slug !== undefined && (corsBlockedSlug === slug || corsBlockedSlugs.has(slug)),
  );
  const sizeStyle = $derived(SIZE_STYLES[size]);
  const glyphMask = $derived(size === "sm" && profile?.kind === "tile" ? glyph : undefined);
  const plated = $derived(size !== "sm" || (profile?.kind === "tile" && glyphMask === undefined));
  const maskUrl = $derived.by(() => {
    if (glyphMask !== undefined) return glyphMask.mask;
    if (profile?.kind === "mono") return logo;

    return undefined;
  });
  const style = $derived.by(() => {
    if (glyphMask !== undefined) return artworkStyle(glyphMask.bounds, sizeStyle.inkSpan);
    if (profile?.kind === "tile") return artworkStyle(FULL_BOUNDS, 1);

    return artworkStyle(profile?.bounds ?? FULL_BOUNDS, sizeStyle.inkSpan);
  });
  const masked = $derived(maskUrl !== undefined || profile === undefined);
</script>

<span
  aria-hidden="true"
  class={cn(
    "relative block shrink-0 overflow-hidden",
    sizeStyle.box,
    plated && PLATE_CLASS,
    className,
  )}
>
  {#if failed || logo === undefined}
    <BlocksIcon class="text-muted-foreground absolute" {style} />
  {:else if corsBlocked}
    <img
      src={logo}
      alt=""
      decoding="async"
      class={cn(
        "absolute object-contain transition-opacity duration-150",
        profile === undefined && "opacity-0",
      )}
      {style}
      onload={() => {
        if (slug !== undefined) loaded = { slug, profile: NEUTRAL_PROFILE, glyph: undefined };
      }}
      onerror={() => {
        if (slug === undefined) return;

        failedSlugs.add(slug);
        failedSlug = slug;
      }}
    >
  {:else}
    <img
      src={logo}
      alt=""
      crossorigin="anonymous"
      decoding="async"
      class={cn("absolute object-contain transition-opacity duration-150", masked && "opacity-0")}
      {style}
      onload={(event) => {
        if (slug === undefined) return;

        const image = event.currentTarget;
        if (!(image instanceof HTMLImageElement)) return;

        const measured = profileToolkitLogo(slug, image);

        loaded = {
          slug,
          profile: measured,
          glyph:
            size === "sm" && measured.kind === "tile"
              ? toolkitGlyphMask(slug, image)
              : undefined,
        };
      }}
      onerror={() => {
        if (slug === undefined) return;

        corsBlockedSlugs.add(slug);
        corsBlockedSlug = slug;
      }}
    >
    {#if masked}
      <span
        class={cn(
          "toolkit-glyph absolute transition-opacity duration-150",
          profile === undefined && "opacity-0",
        )}
        style="--toolkit-mask:url('{maskUrl ?? logo}');{style}"
      ></span>
    {/if}
  {/if}
</span>

<style>
  .toolkit-glyph {
    background-color: currentcolor;
    -webkit-mask-image: var(--toolkit-mask);
    -webkit-mask-position: center;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-size: contain;
    mask-image: var(--toolkit-mask);
    mask-position: center;
    mask-repeat: no-repeat;
    mask-size: contain;
  }
</style>
