<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "@/svelte/editor/presets";
  import { hasInteractiveNode } from "@/isomorphic";
  import Tiptap from "@/svelte/editor/Tiptap.svelte";
  import "./tiptap.css";
  import InteractiveContent from "./InteractiveContent.svelte";
  import StaticContent from "./StaticContent.svelte";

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
  const isInteractive = $derived(hasInteractiveNode(content));
</script>

<div {...rest} class={className}>
  {#if editable}
    <Tiptap
      {type}
      bind:json={content}
      {editable}
      autofocus={config.autofocus ?? false}
      smallerHeadings={config.smallerHeadings ?? false}
      disableDefaultExtensions={config.disableDefaultExtensions ?? false}
      ignoreCmdEnter={config.ignoreCmdEnter ?? false}
      ignoreEnter={config.ignoreEnter ?? false}
      shiftEnterIsNewLine={config.shiftEnterIsNewLine ?? false}
      fuckYourPadding={true}
    />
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
