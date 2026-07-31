<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { hasInteractiveNode } from "#isomorphic/index.ts";
  import "./tiptap.css";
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
    devMode?: boolean;
  }

  const { content, type, config, devMode = false, class: className, ...rest }: Props = $props();

  const renderer = $derived(hasInteractiveNode(content) ? "interactive" : "static");

  const observeReadOnlySelection = (container: HTMLElement) =>
    registerReadOnlyMentionSelection(container);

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

<div {@attach observeReadOnlySelection} {...rest} class={className} {oncopy} {onmouseup}>
  {#if renderer === "interactive"}
    <InteractiveContent {content} {type} {config} class="read-only" />
  {:else}
    <StaticContent {content} {type} {config} class="read-only" />
  {/if}
  {#if devMode}
    <div class="text-xs text-muted-foreground">Used {renderer} renderer</div>
  {/if}
</div>
