<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { hasInteractiveNode } from "#isomorphic/index.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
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
    content?: JSONContent;
    type: PresetType;
    config: PresetConfig;
    editable: boolean;
    devMode?: boolean;
  }

  let {
    content = $bindable<JSONContent>(),
    type,
    config,
    editable,
    devMode = false,
    class: className,
    ...rest
  }: Props = $props();
  const isInteractive = $derived(editable ? false : hasInteractiveNode(content));
  const renderer = $derived.by(() => {
    if (editable) return "tiptap";
    return isInteractive ? "interactive" : "static";
  });
  const observeReadOnlySelection = (container: HTMLElement) => {
    if (editable) return;
    return registerReadOnlyMentionSelection(container);
  };

  // Read-only branches render plain DOM, so copies would otherwise be serialized
  // by the browser (WebKit inlines computed styles into spans, which mangles
  // formatting on re-paste). The live editor branch is left to ProseMirror.
  const oncopy = (event: ClipboardEvent & { currentTarget: EventTarget & HTMLDivElement }) => {
    if (editable) return;
    handleCanonicalCopy(event, event.currentTarget);
  };

  const onmouseup = (event: MouseEvent & { currentTarget: EventTarget & HTMLDivElement }) => {
    if (editable || event.detail < 3) return;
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
  {#if renderer === "tiptap"}
    <Tiptap
      {type}
      bind:json={content}
      {editable}
      autofocus={config.autofocus ?? false}
      compactProse={config.compactProse ?? false}
      disableDefaultExtensions={config.disableDefaultExtensions ?? false}
      ignoreCmdEnter={config.ignoreCmdEnter ?? false}
      ignoreEnter={config.ignoreEnter ?? false}
      shiftEnterIsNewLine={config.shiftEnterIsNewLine ?? false}
      fuckYourPadding={true}
    />
  {:else if renderer === "interactive"}
    <InteractiveContent {content} {type} {config} class="read-only" />
  {:else}
    <StaticContent {content} {type} {config} class="read-only" />
  {/if}
  {#if devMode}
    <div class="text-xs text-muted-foreground">Used {editable ? "tiptap" : renderer} renderer</div>
  {/if}
</div>
