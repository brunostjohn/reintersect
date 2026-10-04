<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import type { EmbedMenu, EmbedVideoPhase, VideoEmbedTarget } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    EMBED_PROVIDER_NAMES,
    embedPlayerUrl,
    isIframeEmbed,
  } from "@reintersect/effect/schema/embeds";
  import { cn } from "@reintersect/ui/utils";
  import { FLOATING_SURFACE_CLASS } from "@reintersect/ui/video-player";
  import { Option } from "effect";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { useReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import ReferenceBlockFrame from "#svelte/nodes/referenceBlock/ReferenceBlockFrame.svelte";
  import EmbedFallback from "./EmbedFallback.svelte";
  import EmbedIframe from "./EmbedIframe.svelte";
  import EmbedScreenStudioPlayer from "./EmbedScreenStudioPlayer.svelte";
  import EmbedVideoPoster from "./EmbedVideoPoster.svelte";
  import { EMBED_PORTRAIT_MAX_HEIGHT, embedVideoAspect } from "./frame";
  import { embedPosterImages, firstLivePoster } from "./poster";

  interface Props {
    target: VideoEmbedTarget;
    attrs: ExternalReferenceAttrs;
    details: WebReferenceDetails | undefined;
    title: string | undefined;
    editable: boolean;
    selected: boolean;
    interactive: boolean;
    menu?: EmbedMenu;
    fallback?: Snippet;
    class?: string;
  }

  const {
    target,
    attrs,
    details,
    title,
    editable,
    selected,
    interactive,
    menu,
    fallback,
    class: className,
  }: Props = $props();

  const GLASS_MENU_TRIGGER_CLASS = cn(
    FLOATING_SURFACE_CLASS,
    "m-0 size-8 p-0 text-primary hover:bg-muted/60 hover:text-primary",
  );

  const adapter = useExternalReferenceAdapter();
  const data = useReferenceDataAdapter();

  let phase = $state<EmbedVideoPhase>("poster");

  const provider = $derived(EMBED_PROVIDER_NAMES[target._tag]);
  const label = $derived(title ?? m.editor_references_embed_video_fallback({ provider }));
  const aspect = $derived(embedVideoAspect(target, details));
  const width = $derived(
    aspect < 1 ? `width: min(100%, ${EMBED_PORTRAIT_MAX_HEIGHT * aspect}px)` : undefined,
  );
  const screenStudioMedia = $derived(data?.embedMedia?.screenStudio);
  const images = $derived(
    embedPosterImages({
      target,
      details,
      aspect,
      linkImage: data?.imageUrls?.linkImage,
      screenStudioMedia,
    }),
  );
  const screenStudioSrc = $derived(
    target._tag === "screenStudio"
      ? screenStudioMedia?.({ id: target.id, media: "video" })
      : undefined,
  );
  const playable = $derived(isIframeEmbed(target) || screenStudioSrc !== undefined);
  const posterUrl = $derived(
    Option.getOrNull(Option.map(firstLivePoster(images), (image) => image.src)),
  );
  const started = $derived(phase === "loading" || phase === "playing");

  const play = () => {
    if (phase !== "poster") return;

    phase = "loading";
    adapter?.onReferenceEmbedPlayed?.({ embed: target._tag });
  };

  const settle = (next: EmbedVideoPhase) => () => {
    phase = next;
  };
</script>

{#if phase === "failed"}
  <EmbedFallback
    {attrs}
    {details}
    {title}
    {selected}
    {fallback}
    provider={target._tag}
    class={className}
  />
{:else}
  <ReferenceBlockFrame
    {attrs}
    {selected}
    class={cn("bg-black hover:bg-black", className)}
    style={width}
    data-embed={target._tag}
  >
    <div class="relative w-full" style:aspect-ratio={aspect}>
      {#if started && isIframeEmbed(target)}
        <EmbedIframe
          {target}
          src={embedPlayerUrl(target, { theme: "light", autoplay: true })}
          title={m.editor_references_embed_player_title({ provider })}
          class="absolute inset-0 size-full bg-black"
          onload={settle("playing")}
        />
      {:else if started && screenStudioSrc}
        <EmbedScreenStudioPlayer
          src={screenStudioSrc}
          {posterUrl}
          title={label}
          aspectRatio={aspect}
          onready={settle("playing")}
          onfailed={settle("failed")}
        />
      {/if}
      <div
        class={cn(
          "absolute inset-0 transition-opacity duration-300 ease-out",
          phase === "playing" && "pointer-events-none opacity-0",
        )}
        inert={phase === "playing"}
      >
        <EmbedVideoPoster
          provider={target._tag}
          {images}
          interactive={interactive && playable}
          {editable}
          title={label}
          href={attrs.url}
          busy={phase === "loading"}
          onplay={play}
        />
      </div>
      {#if editable && menu}
        <div class="dark absolute right-2.5 top-2.5" data-embed-menu>
          {@render menu(GLASS_MENU_TRIGGER_CLASS)}
        </div>
      {/if}
    </div>
  </ReferenceBlockFrame>
{/if}
