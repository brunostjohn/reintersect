<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ExtensionConfig, ExtensionType } from "$lib/components/tiptap/extensions";
  import "$lib/components/tiptap/tiptap.css";
  import type { HTMLAttributes } from "svelte/elements";
  import { Tiptap } from "$lib/components/tiptap";
  import StaticContent from "$lib/components/tiptap/StaticContent.svelte";
  import InteractiveContent from "$lib/components/tiptap/SvelteRenderer/InteractiveContent.svelte";
  import { hasInteractiveNode } from "$lib/components/tiptap/utils";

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
    {@const staticOrInteractive = !editable && isInteractive ? "interactive" : "static"}
    <div class="text-xs text-muted-foreground">
      Used {editable ? "tiptap" : staticOrInteractive} renderer
    </div>
  {/if}
</div>
