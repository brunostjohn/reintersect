<script module lang="ts">
  import type { PresetType } from "#svelte/editor/presets/index.ts";

  const LINK_PREVIEW_TYPES = new Set<PresetType>(["posts", "comments", "decisions"]);

  const GALLERY_NODES = ["image", "file"] as const;

  const PREVIEWABLE_LINK_MARKS = ["link", "provenance"] as const;
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig } from "#svelte/editor/presets/index.ts";
  import type { ImageColumn } from "#svelte/nodes/image/pictureSources.ts";
  import type { VideoPresentation } from "#svelte/nodes/video/presentation.ts";
  import { hasInteractiveNode, hasMarks, hasNode } from "@reintersect/tiptap/isomorphic";
  import "./tiptap.css";
  import { provideImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import GalleryHost from "#svelte/nodes/image/gallery/GalleryHost.svelte";
  import { setImageColumn } from "#svelte/nodes/image/imageColumn.ts";
  import LinkPreviewHost from "#svelte/nodes/linkPreview/LinkPreviewHost.svelte";
  import { setVideoPresentation } from "#svelte/nodes/video/presentation.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { handleCanonicalCopy } from "./copyCanonicalizer";
  import InteractiveContent from "./InteractiveContent.svelte";
  import StaticContent from "./StaticContent.svelte";
  import {
    registerReadOnlyMentionSelection,
    selectTripleClickedBlock,
  } from "./selectionNormalizer";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    content: JSONContent;
    type: PresetType;
    config: PresetConfig;
    memoKey: string;
    devMode?: boolean;
    imageColumn?: ImageColumn;
    videoPresentation?: VideoPresentation;
  }

  const {
    content,
    type,
    config,
    memoKey,
    devMode = false,
    imageColumn,
    videoPresentation,
    class: className,
    ...rest
  }: Props = $props();

  const renderer = $derived(hasInteractiveNode(content) ? "interactive" : "static");
  const galleryFed = $derived(renderer === "interactive" && hasNode(content, GALLERY_NODES));

  const interactive = useRichContentInteractive();
  const gallery = provideImageGallery();
  setImageColumn(() => imageColumn);
  setVideoPresentation(() => videoPresentation);
  const linkPreview = $derived(
    interactive.current &&
      LINK_PREVIEW_TYPES.has(type) &&
      hasMarks(content, PREVIEWABLE_LINK_MARKS),
  );
  let element = $state<HTMLDivElement | null>(null);

  const observeReadOnlySelection = $derived(
    interactive.current
      ? (container: HTMLElement) => registerReadOnlyMentionSelection(container)
      : undefined,
  );

  // Both renderers produce plain DOM, so copies would otherwise be serialized by the browser
  // (WebKit inlines computed styles into spans, which mangles formatting on re-paste).
  const oncopy = (event: ClipboardEvent & { currentTarget: EventTarget & HTMLDivElement }) => {
    handleCanonicalCopy(event, event.currentTarget);
  };

  const onmouseup = (event: MouseEvent & { currentTarget: EventTarget & HTMLDivElement }) => {
    if (event.detail < 3) return;
    const selection = event.currentTarget.ownerDocument.getSelection();
    if (!selection) return;
    selectTripleClickedBlock({
      container: event.currentTarget,
      selection,
      target: event.target,
    });
  };
</script>

<div
  bind:this={element}
  {@attach observeReadOnlySelection}
  {...rest}
  class={className}
  {oncopy}
  {onmouseup}
>
  {#if renderer === "interactive"}
    <InteractiveContent {content} {type} {config} class="read-only" />
  {:else}
    <StaticContent {content} {type} {config} {memoKey} class="read-only" />
  {/if}
  {#if devMode}
    <!-- i18n-ignore: dev-only renderer debug label -->
    <div class="text-xs text-muted-foreground">Used {renderer} renderer</div>
  {/if}
</div>

{#if galleryFed}
  <GalleryHost {gallery} />
{/if}
{#if linkPreview}
  <LinkPreviewHost root={element} />
{/if}
