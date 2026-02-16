<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ExtensionType } from "./extensions";
  import type { ExtensionConfig } from "./extensions";
  import "./tiptap.css";
  import { Tiptap } from "$lib/components/tiptap";
  import { hasInteractiveNode } from "./utils";
  import StaticContent from "./StaticContent.svelte";
  import InteractiveContent from "./SvelteRenderer/InteractiveContent.svelte";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    content?: JSONContent;
    type: ExtensionType;
    config: ExtensionConfig;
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
  const isInteractive = $derived(hasInteractiveNode(content));
</script>

<div {...rest} class={className}>
  {#if editable}
    <Tiptap {type} bind:json={content} {editable} fuckYourPadding={true} />
  {:else if isInteractive}
    <InteractiveContent {content} {type} {config} class="read-only" />
  {:else}
    <StaticContent {content} {type} {config} class="read-only" />
  {/if}
  {#if devMode}
    <div class="text-xs text-muted-foreground">
      Used {editable ? "tiptap" : isInteractive ? "interactive" : "static"} renderer
    </div>
  {/if}
</div>
